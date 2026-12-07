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
 * Returns active frontmost macOS application name and window title using AppleScript.
 */
export async function getActiveMacWindow() {
  const script = `
    tell application "System Events"
      set frontApp to first application process whose frontmost is true
      set appName to name of frontApp
      set winTitle to ""
      try
        if (count of windows of frontApp) > 0 then
          set winTitle to name of front window of frontApp
        end if
      end try
      return appName & "|||" & winTitle
    end tell
  `;

  try {
    const { stdout } = await execFileAsync('osascript', ['-e', script], { timeout: 2500 });
    const trimmed = stdout.trim();
    const [app = 'Unknown', title = ''] = trimmed.split('|||');
    return { app: app.trim(), title: title.trim() };
  } catch (err) {
    return { app: 'macOS', title: '', error: err.message };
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
            source: 'macos',
            app: win.app,
            title: win.title || win.app,
            url: '',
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
  // Run first poll shortly after startup
  setTimeout(poll, 1500);

  return {
    stop() {
      if (timer) clearInterval(timer);
    }
  };
}
