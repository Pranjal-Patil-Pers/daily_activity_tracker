import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const AFK_THRESHOLD_SECONDS = 180; // 3 minutes of no input = AFK

/**
 * Returns system idle time in seconds using macOS IOHIDSystem (no permissions required).
 */
export async function getMacIdleSeconds() {
  try {
    const { stdout } = await execFileAsync('ioreg', ['-c', 'IOHIDSystem'], { timeout: 2000 });
    const match = stdout.match(/"HIDIdleTime"\s*=\s*(\d+)/);
    if (match && match[1]) {
      return Math.floor(Number(match[1]) / 1e9);
    }
  } catch {
    // Non-macOS or sandboxed fallback
  }
  return 0;
}

/**
 * Returns active frontmost macOS application's real display name (resolving Electron apps
 * like Antigravity / VS Code / Cursor from their .app bundle name), window title,
 * and active browser tab URL + title when Chrome/Safari/Brave/Arc is focused.
 */
export async function getActiveMacWindow() {
  const script = `
    tell application "System Events"
      set frontApp to first application process whose frontmost is true
      set procName to name of frontApp
      set displayName to procName
      try
        set appFile to application file of frontApp
        set bundleName to name of appFile
        if bundleName ends with ".app" then
          set displayName to text 1 thru -5 of bundleName
        else
          set displayName to bundleName
        end if
      end try
      set winTitle to ""
      try
        if (count of windows of frontApp) > 0 then
          set winTitle to name of front window of frontApp
        end if
      end try
    end tell

    set tabUrl to ""
    set tabTitle to ""
    if displayName is "Google Chrome" or procName is "Google Chrome" then
      try
        tell application "Google Chrome"
          if (count of windows) > 0 then
            set tabUrl to URL of active tab of front window
            set tabTitle to title of active tab of front window
          end if
        end tell
      end try
    else if displayName is "Safari" or procName is "Safari" then
      try
        tell application "Safari"
          if (count of windows) > 0 then
            set tabUrl to URL of current tab of front window
            set tabTitle to name of current tab of front window
          end if
        end tell
      end try
    end if

    return displayName & "|||" & winTitle & "|||" & tabUrl & "|||" & tabTitle
  `;

  try {
    const { stdout } = await execFileAsync('osascript', ['-e', script], { timeout: 2500 });
    const trimmed = stdout.trim();
    const [app = 'Unknown', winTitle = '', tabUrl = '', tabTitle = ''] = trimmed.split('|||');
    const cleanApp = app.trim();
    const cleanUrl = tabUrl.trim();
    const cleanTitle = (tabTitle.trim() || winTitle.trim() || cleanApp);
    return {
      app: cleanApp,
      title: cleanTitle,
      url: cleanUrl,
      isBrowser: Boolean(cleanUrl)
    };
  } catch (err) {
    return { app: 'macOS', title: '', url: '', isBrowser: false, error: err.message };
  }
}

export function startMacWatcher({ onHeartbeat, intervalMs = 5000 }) {
  let timer = null;
  let running = false;

  async function poll() {
    if (running) return;
    running = true;
    try {
      const idleSec = await getMacIdleSeconds();
      if (idleSec >= AFK_THRESHOLD_SECONDS) {
        onHeartbeat({
          source: 'macos',
          app: 'AFK',
          title: `Away from keyboard (${Math.round(idleSec / 60)}m idle)`,
          url: '',
          domain: '',
          isAfk: true,
          intervalSec: Math.round(intervalMs / 1000)
        });
      } else {
        const win = await getActiveMacWindow();
        if (win.app && win.app !== 'macOS') {
          onHeartbeat({
            source: win.isBrowser ? 'chrome' : 'macos',
            app: win.app,
            title: win.title || win.app,
            url: win.url || '',
            domain: '',
            isAfk: false,
            intervalSec: Math.round(intervalMs / 1000)
          });
        }
      }
    } catch {
      // Ignore transient poll errors
    } finally {
      running = false;
    }
  }

  timer = setInterval(poll, intervalMs);
  setTimeout(poll, 1500);

  return {
    stop() {
      if (timer) clearInterval(timer);
    }
  };
}
