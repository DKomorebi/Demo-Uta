using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

// 只关联本应用启动的服务。宿主异常退出后由系统关闭最后一个句柄。
internal sealed class RuntimeJob : IDisposable
{
    private const uint KillOnClose = 0x2000;
    private const int ExtendedLimitInformation = 9;
    private readonly SafeFileHandle handle = CreateJobObject(IntPtr.Zero, null);

    [StructLayout(LayoutKind.Sequential)]
    private struct JobLimits
    {
        public long ProcessTime, JobTime;
        public uint Flags;
        public UIntPtr MinimumWorkingSet, MaximumWorkingSet;
        public uint ActiveProcesses;
        public UIntPtr Affinity;
        public uint Priority, Scheduling;
        public ulong ReadCount, WriteCount, OtherCount, ReadBytes, WriteBytes, OtherBytes;
        public UIntPtr ProcessMemory, JobMemory, PeakProcessMemory, PeakJobMemory;
    }

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern SafeFileHandle CreateJobObject(IntPtr attributes, string name);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool SetInformationJobObject(SafeFileHandle job, int kind, ref JobLimits limits, int size);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool AssignProcessToJobObject(SafeFileHandle job, IntPtr process);

    public void Attach(Process service)
    {
        var limits = new JobLimits { Flags = KillOnClose };
        if (handle.IsInvalid ||
            !SetInformationJobObject(handle, ExtendedLimitInformation, ref limits, Marshal.SizeOf(limits)) ||
            !AssignProcessToJobObject(handle, service.Handle))
            throw new Win32Exception(Marshal.GetLastWin32Error());
    }

    public void Dispose() { handle.Dispose(); }
}
