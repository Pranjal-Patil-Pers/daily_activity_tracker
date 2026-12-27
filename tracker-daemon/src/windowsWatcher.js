import { execFile } from 'node:child_process';
import os from 'node:os';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const AFK_THRESHOLD_SECONDS = 180; // 3 minutes of no input = AFK

const FRIENDLY_APP_NAMES = {
  code: 'Visual Studio Code',
  cursor: 'Cursor',
  chrome: 'Google Chrome',
  msedge: 'Microsoft Edge',
  firefox: 'Firefox',
  brave: 'Brave Browser',
  windowsterminal: 'Windows Terminal',
  wt: 'Windows Terminal',
  powershell: 'PowerShell',
  pwsh: 'PowerShell',
  slack: 'Slack',
  discord: 'Discord',
  notion: 'Notion',
  obsidian: 'Obsidian',
  spotify: 'Spotify',
  explorer: 'File Explorer',
  excel: 'Microsoft Excel',
  winword: 'Microsoft Word',
  teams: 'Microsoft Teams',
  zoom: 'Zoom'
};

const PS_SCRIPT = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;

public class DayPulseWin32 {
  [DllImport("user32.dll")]
  public static extern IntPtr GetForegroundWindow();

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);

  [DllImport("user32.dll")]
  public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);

  [StructLayout(LayoutKind.Sequential)]
  public struct LASTINPUTINFO {
    public uint cbSize;
    public uint dwTime;
  }

  [DllImport("user32.dll")]
  public static extern bool GetLastInputInfo(ref LASTINPUTINFO plii);

  public static uint GetIdleSeconds() {
    LASTINPUTINFO lii = new LASTINPUTINFO();
    lii.cbSize = (uint)Marshal.SizeOf(typeof(LASTINPUTINFO));
    if (!GetLastInputInfo(ref lii)) return 0;
    uint tick = (uint)Environment.TickCount;
    return (tick - lii.dwTime) / 1000;
  }
}
"@

$idle = [DayPulseWin32]::GetIdleSeconds()
$hwnd = [DayPulseWin32]::GetForegroundWindow()
$sb = New-Object System.Text.StringBuilder 512
[void][DayPulseWin32]::GetWindowText($hwnd, $sb, $sb.Capacity)
$title = $sb.ToString()
$pidOut = 0
[void][DayPulseWin32]::GetWindowThreadProcessId($hwnd, [ref]$pidOut)
$procName = "Unknown"
if ($pidOut -gt 0) {
  try {
    $proc = Get-Process -Id $pidOut -ErrorAction Stop
    $procName = $proc.ProcessName
  } catch {}
}
Write-Output "$idle|||$procName|||$title"
`;

/**
 * Polls active Windows foreground window title, process name, and Win32 idle time.
 * Zero external dependencies — uses built-in PowerShell + Win32 user32.dll APIs.
 */
export async function getActiveWindowsSnapshot() {
  try {
    const encoded = Buffer.from(PS_SCRIPT, 'utf16le').toString('base64');
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded],
      { timeout: 4000, windowsHide: true }
    );
    const line = stdout.trim().split(/\r?\n/).pop() || '';
    const [idleStr = '0', procRaw = 'Unknown', winTitle = ''] = line.split('|||');
    const idleSec = Number(idleStr) || 0;
    const key = procRaw.trim().toLowerCase();
    const app = FRIENDLY_APP_NAMES[key] || procRaw.trim() || 'Windows';
    return {
      idleSec,
      app,
      title: winTitle.trim() || app
    };
  } catch (err) {
    return { idleSec: 0, app: 'Windows', title: '', error: err.message };
  }
}

export function startWindowsWatcher({ onHeartbeat, intervalMs = 5000 }) {
  let timer = null;
  let running = false;
  const deviceName = os.hostname() || 'Windows Laptop';

  async function poll() {
    if (running) return;
    running = true;
    try {
      const snap = await getActiveWindowsSnapshot();
      if (snap.idleSec >= AFK_THRESHOLD_SECONDS) {
        onHeartbeat({
          source: 'windows',
          device: deviceName,
          app: 'AFK',
          title: `Away from keyboard (${Math.round(snap.idleSec / 60)}m idle)`,
          url: '',
          domain: '',
          isAfk: true,
          intervalSec: Math.round(intervalMs / 1000)
        });
      } else if (snap.app && snap.app !== 'Windows') {
        onHeartbeat({
          source: 'windows',
          device: deviceName,
          app: snap.app,
          title: snap.title || snap.app,
          url: '',
          domain: '',
          isAfk: false,
          intervalSec: Math.round(intervalMs / 1000)
        });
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
