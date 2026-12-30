# Windows only. Keeps a process and everything it starts in one job: when the process ends, for whatever reason, Windows
# ends the rest. Bash hides its children from taskkill, so following parents is not enough. Says "ready" once it holds.
param([int]$Id)
$ErrorActionPreference = 'Stop'

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

public static class Together {
  const uint END_ALL_WHEN_CLOSED = 0x2000;
  const int EXTENDED_LIMITS = 9;

  [StructLayout(LayoutKind.Sequential)]
  struct Limits {
    public long ProcessTime, JobTime;
    public uint Flags;
    public UIntPtr SmallestSet, LargestSet;
    public uint MostProcesses;
    public UIntPtr Affinity;
    public uint Priority, Scheduling;
    public ulong Reads, Writes, Others, ReadBytes, WrittenBytes, OtherBytes;
    public UIntPtr ProcessMemory, JobMemory, PeakProcessMemory, PeakJobMemory;
  }

  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern IntPtr CreateJobObject(IntPtr attributes, string name);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool SetInformationJobObject(IntPtr job, int kind, ref Limits limits, int size);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);

  public static bool Keep(IntPtr process) {
    var job = CreateJobObject(IntPtr.Zero, null);
    var limits = new Limits { Flags = END_ALL_WHEN_CLOSED };
    return SetInformationJobObject(job, EXTENDED_LIMITS, ref limits, Marshal.SizeOf(limits)) && AssignProcessToJobObject(job, process);
  }
}
'@

$process = [System.Diagnostics.Process]::GetProcessById($Id)
if (-not [Together]::Keep($process.Handle)) { exit 1 }
[Console]::Out.WriteLine('ready')
$process.WaitForExit()
