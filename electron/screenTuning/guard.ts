import { spawn, type ChildProcess } from 'node:child_process'

/**
 * The screen's guard (owner, 03.12.2026: «приложение вылетело а настройки экрана остались, такого быть не должно»). While
 * a preset is on, screen-tuning-restore.json holds each monitor's own ramp and NVIDIA's vibrance from before it. A small
 * hidden PowerShell waits for the app's main process to end: a proper close deletes that file first, so the guard does
 * nothing; a crash leaves it, and the guard puts the monitors back at once instead of at the next start. HDR monitors'
 * colour profiles stay for the next start (the file is then kept for it).
 *
 * PowerShell, not a copy of the app: the app's own exe cannot run scripts (the runAsNode fuse is off).
 */

const quote = (text: string) => `'${text.replace(/'/g, "''")}'`

const GUARD_TYPE = String.raw`
using System;
using System.Runtime.InteropServices;
public static class RaidOsScreenGuard {
  [DllImport("gdi32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateDCW(string driver, string device, string port, IntPtr mode);
  [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
  [DllImport("gdi32.dll")] static extern bool SetDeviceGammaRamp(IntPtr dc, ushort[] ramp);
  public static bool Ramp(string name, ushort[] ramp) {
    IntPtr dc = CreateDCW(null, name, null, IntPtr.Zero);
    if (dc == IntPtr.Zero) return false;
    try { return SetDeviceGammaRamp(dc, ramp); } finally { DeleteDC(dc); }
  }
  [DllImport("nvapi64.dll", EntryPoint = "nvapi_QueryInterface", CallingConvention = CallingConvention.Cdecl)] static extern IntPtr Query(uint id);
  [StructLayout(LayoutKind.Sequential)] public struct Dvc { public uint version; public int current; public int min; public int max; }
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int InitFn();
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int EnumFn(uint index, out IntPtr handle);
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int InfoFn(IntPtr handle, uint output, ref Dvc info);
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int SetFn(IntPtr handle, uint output, int level);
  static T Fn<T>(uint id) where T : class { IntPtr p = Query(id); return p == IntPtr.Zero ? null : (T)(object)Marshal.GetDelegateForFunctionPointer(p, typeof(T)); }
  public static void Vibrance(int percent) {
    try {
      InitFn init = Fn<InitFn>(0x0150e828); EnumFn enumerate = Fn<EnumFn>(0x9abdd40d);
      InfoFn info = Fn<InfoFn>(0x4085de45); SetFn set = Fn<SetFn>(0x172409b4);
      if (init == null || enumerate == null || info == null || set == null || init() != 0) return;
      for (uint index = 0; index < 8; index++) {
        IntPtr handle;
        if (enumerate(index, out handle) != 0 || handle == IntPtr.Zero) break;
        Dvc dvc = new Dvc(); dvc.version = 16 | (1 << 16);
        if (info(handle, 0, ref dvc) != 0 || dvc.max <= dvc.min) continue;
        double share = Math.Min(1.0, Math.Max(0.0, (percent - 50) / 50.0));
        set(handle, 0, (int)Math.Round(share * dvc.max));
      }
    } catch { }
  }
}
`

/** The guard's script: waits for `pid` to end, then puts back what `file` holds. */
export function guardScript(pid: number, file: string): string {
  return [
    "$ErrorActionPreference = 'SilentlyContinue'",
    `Add-Type -TypeDefinition @'\n${GUARD_TYPE}\n'@`,
    `$app = $null; try { $app = [System.Diagnostics.Process]::GetProcessById(${Math.trunc(pid)}) } catch { }`,
    'if ($app) { $app.WaitForExit() }',
    'Start-Sleep -Milliseconds 300',
    `$file = ${quote(file)}`,
    'if (-not (Test-Path -LiteralPath $file)) { exit 0 }',
    '$saved = Get-Content -LiteralPath $file -Raw | ConvertFrom-Json',
    'if (-not $saved) { exit 0 }',
    'if ($saved.ramps) { foreach ($entry in $saved.ramps.PSObject.Properties) { $ramp = [uint16[]]@($entry.Value); if ($ramp.Length -eq 768) { $name = $entry.Name; if ($name -match \'DISPLAY(\\d+)$\') { $name = \'\\\\.\\DISPLAY\' + $Matches[1] }; [void][RaidOsScreenGuard]::Ramp($name, $ramp) } } }',
    'if ($saved.vibrance -ne $null) { [RaidOsScreenGuard]::Vibrance([int]$saved.vibrance) }',
    // HDR monitors' profiles: the app's next start puts them back, so the file is kept for it
    '$profiles = 0; if ($saved.profiles) { $profiles = @($saved.profiles.PSObject.Properties).Count }',
    'if ($profiles -eq 0) { Remove-Item -LiteralPath $file -Force }',
  ].join('\n')
}

let guard: ChildProcess | null = null

/** Starts the guard once per run (again only if it ended). */
export function ensureGuard(powershell: string, file: string) {
  if (guard && guard.exitCode === null && !guard.killed) return
  try {
    const encoded = Buffer.from(guardScript(process.pid, file), 'utf16le').toString('base64')
    const child = spawn(powershell, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded], {
      detached: true, stdio: 'ignore', windowsHide: true,
    })
    child.on('error', () => { if (guard === child) guard = null })
    child.on('exit', () => { if (guard === child) guard = null })
    child.unref()
    guard = child
  } catch {
    guard = null
  }
}
