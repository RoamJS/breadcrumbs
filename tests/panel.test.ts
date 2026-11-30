import { expect, test } from "@playwright/test";
import { JSDOM } from "jsdom";
import getOrCreatePanel from "~/getOrCreatePanel";
import {
  TOP_LAYOUT_CLASS,
  parsePanelPosition,
  readSelectValue,
  setTopLayout,
} from "~/panelPosition";

test.beforeEach(() => {
  const { window } = new JSDOM(`
    <div class="rm-topbar">
      <span class="rm-open-left-sidebar-btn"></span>
      <div class="rm-topbar__spacer-sm"></div>
      <div class="rm-topbar__left-spacer"></div>
      <input placeholder="Find or Create Page" />
    </div>
  `);
  Object.assign(globalThis, {
    document: window.document,
    HTMLElement: window.HTMLElement,
  });
});

test("keeps the topbar child list intact when mounting breadcrumbs", () => {
  const topbar = document.querySelector(".rm-topbar")!;
  const children = Array.from(topbar.children);
  const panel = getOrCreatePanel();

  expect(Array.from(topbar.children)).toEqual(children);
  expect(panel?.parentElement?.className).toBe("rm-topbar__left-spacer");
  expect(panel?.querySelector(".breadcrumbs-content")).not.toBeNull();
  expect(getOrCreatePanel()).toBe(panel);
  expect(document.querySelectorAll("#roam-breadcrumbs-panel")).toHaveLength(1);
});

test("leaves a recreated sidebar toggle ahead of breadcrumbs", () => {
  const topbar = document.querySelector(".rm-topbar")!;
  const panel = getOrCreatePanel();
  document.querySelector(".rm-open-left-sidebar-btn")!.remove();
  const toggle = document.createElement("span");
  toggle.className = "rm-open-left-sidebar-btn";
  topbar.insertBefore(toggle, topbar.firstChild);

  expect(topbar.firstElementChild).toBe(toggle);
  expect(panel?.parentElement?.className).toBe("rm-topbar__left-spacer");
});

test("waits for the native spacer instead of inserting among native controls", () => {
  document.querySelector(".rm-topbar__left-spacer")!.remove();
  expect(getOrCreatePanel()).toBeNull();
  expect(document.getElementById("roam-breadcrumbs-panel")).toBeNull();
});

test("mounts a top panel at the document body outside Roam's tree", () => {
  const panel = getOrCreatePanel({ position: "top" });

  expect(panel?.parentElement).toBe(document.body);
  expect(panel?.dataset.position).toBe("top");
  expect(
    document.querySelector(".rm-topbar__left-spacer")?.children,
  ).toHaveLength(0);
});

test("moves the existing panel between positions without duplicating it", () => {
  const inlinePanel = getOrCreatePanel({ position: "inline" });
  inlinePanel!.querySelector(".breadcrumbs-content")!.textContent = "trail";

  const topPanel = getOrCreatePanel({ position: "top" });
  expect(topPanel).toBe(inlinePanel);
  expect(topPanel?.parentElement).toBe(document.body);
  expect(topPanel?.textContent).toBe("trail");

  const restoredPanel = getOrCreatePanel({ position: "inline" });
  expect(restoredPanel).toBe(inlinePanel);
  expect(restoredPanel?.parentElement?.className).toBe(
    "rm-topbar__left-spacer",
  );
  expect(restoredPanel?.dataset.position).toBe("inline");
  expect(document.querySelectorAll("#roam-breadcrumbs-panel")).toHaveLength(1);
});

test("removes a top panel when switching inline before the spacer exists", () => {
  getOrCreatePanel({ position: "top" });
  document.querySelector(".rm-topbar__left-spacer")!.remove();

  expect(getOrCreatePanel({ position: "inline" })).toBeNull();
  expect(document.getElementById("roam-breadcrumbs-panel")).toBeNull();
});

test("defaults unknown position settings to inline", () => {
  expect(parsePanelPosition("Top")).toBe("top");
  expect(parsePanelPosition("Inline")).toBe("inline");
  expect(parsePanelPosition(undefined)).toBe("inline");
  expect(parsePanelPosition("top")).toBe("inline");
});

test("reads select values from Roam labels and change events", () => {
  expect(readSelectValue("Top")).toBe("Top");
  expect(readSelectValue({ target: { value: "Inline" } })).toBe("Inline");
  expect(readSelectValue(null)).toBeUndefined();
});

test("toggles the top layout class on the document root", () => {
  setTopLayout({ enabled: true });
  expect(document.documentElement.classList.contains(TOP_LAYOUT_CLASS)).toBe(
    true,
  );
  setTopLayout({ enabled: false });
  expect(document.documentElement.classList.contains(TOP_LAYOUT_CLASS)).toBe(
    false,
  );
});
