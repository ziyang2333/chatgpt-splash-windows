// Test-only .NET Framework host. Every window is invisible on-screen, non-activating
// and created and destroyed exclusively on this thread. No installed app is needed.
using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

public sealed class Surrogate : IDisposable {
    const uint NoActivation = 0x08000000, ToolWindow = 0x80, Layered = 0x80000, Transparent = 0x20;
    const uint Popup = 0x80000000, ShowFlag = 0x40, HideFlag = 0x80;
    const uint NoSizeMoveZOrActivation = 1 | 2 | 4 | 0x10;
    const uint DestroyEvent = 0x8001, ShowEvent = 0x8002, HideEvent = 0x8003;
    delegate void Notice(IntPtr hook,uint kind,IntPtr w,int obj,int child,uint srcThread,uint ms);
    [DllImport("user32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern IntPtr CreateWindowEx(uint ex,string cls,string title,uint style,int x,int y,
       int width,int height,IntPtr owner,IntPtr menu,IntPtr instance,IntPtr param);
    [DllImport("user32.dll", SetLastError=true)]
    static extern bool SetLayeredWindowAttributes(IntPtr w,uint key,byte alpha,uint flags);
    [DllImport("user32.dll", SetLastError=true)]
    static extern bool SetWindowPos(IntPtr w,IntPtr pos,int x,int y,int cx,int cy,uint flags);
    [DllImport("user32.dll", SetLastError=true)] static extern bool DestroyWindow(IntPtr w);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr w);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll", SetLastError=true)] static extern IntPtr SetWinEventHook(
       uint min,uint max,IntPtr dll,Notice callback,uint pid,uint thread,uint flags);
    [DllImport("user32.dll")] static extern bool UnhookWinEvent(IntPtr hook);
    [DllImport("kernel32.dll")] static extern uint GetCurrentProcessId();
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();

    public IntPtr Handle { get; private set; }
    void Prepare(){
        if(Handle==IntPtr.Zero){
            var desktop=SystemInformation.VirtualScreen;
            Handle=CreateWindowEx(NoActivation|ToolWindow|Layered|Transparent,
                "STATIC","Orbit test only",Popup,desktop.Left-1600,desktop.Top-1000,
                960,540,IntPtr.Zero,IntPtr.Zero,IntPtr.Zero,IntPtr.Zero);
            if(Handle==IntPtr.Zero)throw new Win32Exception();
            if(!SetLayeredWindowAttributes(Handle,0,0,2))throw new Win32Exception();
        }
    }
    public IntPtr Open(){
        Prepare();
        if(!IsWindowVisible(Handle))SetVisible(true);
        return Handle;
    }
    public void Hide(){
        if(Handle!=IntPtr.Zero && IsWindowVisible(Handle))SetVisible(false);
    }
    void SetVisible(bool yes){
        if(!SetWindowPos(Handle,IntPtr.Zero,0,0,0,0,NoSizeMoveZOrActivation | (yes?ShowFlag:HideFlag)))
            throw new Win32Exception();
        if(IsWindowVisible(Handle)!=yes || GetForegroundWindow()==Handle)
            throw new InvalidOperationException("Visibility or no-activation invariant failed");
    }
    public void Close(){
        if(Handle==IntPtr.Zero)return;
        if(!DestroyWindow(Handle))throw new Win32Exception();
        Handle=IntPtr.Zero;
    }
    public void Dispose(){Close();}

    // sample is called on the original STA, after each corresponding notification,
    // outside the native callback. The hwnd passed for DESTROY has already expired.
    // A caller may treat SHOW as synthetic foreground for its own test fixture.
    public static void Check(Action<IntPtr,string> sample){
        uint pid=GetCurrentProcessId(),tid=GetCurrentThreadId();
        if(pid==0 || tid==0)throw new InvalidOperationException("Missing local identifiers");
        IntPtr subject=IntPtr.Zero;
        uint expected=0;
        double elapsed=-1;
        var clock=new Stopwatch();
        Notice callback=delegate(IntPtr _,uint kind,IntPtr w,int obj,int child,uint sender,uint time){
            if(w==subject && sender==tid && obj==0 && child==0 && kind==expected && elapsed<0)
                elapsed=clock.Elapsed.TotalMilliseconds;
        };
        // Never global. WinEvent delivery is limited to this process AND test thread.
        IntPtr watch=SetWinEventHook(DestroyEvent,HideEvent,IntPtr.Zero,callback,pid,tid,0);
        if(watch==IntPtr.Zero)throw new Win32Exception();
        try{
            using(var host=new Surrogate()){
                foreach(uint step in new uint[]{ShowEvent,HideEvent,ShowEvent,DestroyEvent,ShowEvent,DestroyEvent}){
                    expected=step;
                    elapsed=-1;
                    string label=step==ShowEvent?"SHOW":step==HideEvent?"HIDE":"DESTROY";
                    if(step==ShowEvent){host.Prepare();subject=host.Handle;}
                    clock.Restart();
                    if(step==ShowEvent)subject=host.Open();
                    else if(step==HideEvent)host.Hide();
                    else host.Close();
                    while(elapsed<0 && clock.ElapsedMilliseconds<2000){
                        Application.DoEvents();
                        if(elapsed<0)Thread.Sleep(1);
                    }
                    if(elapsed<0)throw new TimeoutException("No local "+label+" notification");
                    if(IsWindowVisible(subject)!=(step==ShowEvent) || GetForegroundWindow()==subject)
                        throw new InvalidOperationException("Unexpected dummy state");
                    Console.WriteLine("{0} hwnd={1} dispatch_ms={2:F3}",label,subject,elapsed);
                    if(sample!=null)sample(subject,label);
                }
            }
        }finally{UnhookWinEvent(watch);GC.KeepAlive(callback);}
    }
#if STANDALONE
    [STAThread] public static int Main(){
        try {Check(null);Console.WriteLine("OK: local show, hide, reopen, destroy, recreate.");return 0;}
        catch(Exception e){Console.Error.WriteLine(e);return 1;}
    }
#endif
}
