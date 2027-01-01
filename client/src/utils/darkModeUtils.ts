import { useState, useEffect } from "react";

export type ColorModePreference = "light" | "dark" | "system";

const STORAGE_KEY = "theme";

function getStoredPreference(): ColorModePreference {
  const mode = localStorage.getItem(STORAGE_KEY);
  return mode === "light" || mode === "dark" ? mode : "system";
}

function resolveColorMode(preference: ColorModePreference): "light" | "dark" {
  if (preference === "light" || preference === "dark") return preference;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function applyColorMode(preference: ColorModePreference) {
  const resolved = resolveColorMode(preference);
  if (document.documentElement.getAttribute("data-color-mode") !== resolved) {
    document.documentElement.setAttribute("data-color-mode", resolved);
  }
  window.dispatchEvent(new Event("colorSchemeChange"));
}

export function getColorModePreference(): ColorModePreference {
  return getStoredPreference();
}

/** 设置主题偏好：light / dark 立即生效，system 跟随系统 */
export function setColorModePreference(preference: ColorModePreference) {
  if (preference === "system") {
    localStorage.removeItem(STORAGE_KEY);
  } else {
    localStorage.setItem(STORAGE_KEY, preference);
  }
  applyColorMode(preference);
}

/** 循环切换主题：从 system 出发先切到与当前外观相反的固定模式，保证每次点击都有可见变化 */
export function cycleColorModePreference(): ColorModePreference {
  const current = getStoredPreference();
  let next: ColorModePreference;
  if (current === "system") {
    next = resolveColorMode("system") === "dark" ? "light" : "dark";
  } else if (current === "light") {
    next = "dark";
  } else {
    next = "system";
  }
  setColorModePreference(next);
  return next;
}

export function listenSystemMode() {
  const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");

  function darkModeHandler() {
    applyColorMode(getStoredPreference());
  }

  darkModeHandler();
  mediaQuery.addEventListener("change", darkModeHandler);
}

export function getCurrentColorMode(): "light" | "dark" {
  return (
    (document.documentElement.getAttribute("data-color-mode") as
      | "light"
      | "dark") || "light"
  );
}

export function useColorMode() {
  const [colorMode, setColorMode] = useState<"light" | "dark">(
    getCurrentColorMode()
  );

  useEffect(() => {
    const updateColorMode = () => {
      setColorMode(getCurrentColorMode());
    };

    // 初始设置
    updateColorMode();

    // 监听颜色模式变化事件
    window.addEventListener("colorSchemeChange", updateColorMode);

    // 清理函数
    return () => {
      window.removeEventListener("colorSchemeChange", updateColorMode);
    };
  }, []);

  return colorMode;
}
