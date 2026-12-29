using System;
using System.Diagnostics;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

// No window titles, keyboard hooks, screenshots, application injection or process changes.
internal static class AppWindows {
    internal const string AppId = "OpenAI.Codex_2p2nqsd0c76g0!App";
    delegate bool Visitor(IntPtr w,IntPtr unused);
    [DllImport("user32.dll")] static extern bool EnumWindows(Visitor each, IntPtr data);
    [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr w,out int pid);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr w,StringBuilder name,int size);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetWindowLong(IntPtr w,int index);
    [DllImport("user32.dll")] internal static extern bool IsWindowVisible(IntPtr w);
    [DllImport("user32.dll")] internal static extern bool IsIconic(IntPtr w);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr w,int cmd);
    [DllImport("user32.dll")] internal static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] internal static extern bool SetWindowPos(IntPtr w,IntPtr after,int x,int y,int width,int height,uint flags);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr w,int key,out int state,int bytes);
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int access,bool inherit,int pid);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,ExactSpelling=true)] static extern int GetApplicationUserModelId(IntPtr p,ref uint len,StringBuilder id);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern IntPtr OpenMutex(int access,bool inherit,string name);
    public const string IntroLock=@"Local\OrbitDawn.Public.Intro";
    public static bool LauncherOpen(){
        var h=OpenMutex(0x100000,false,IntroLock);
        if(h==IntPtr.Zero)return false;
        CloseHandle(h);return true;
    }
    internal static bool IsApp(int pid){
        var h=OpenProcess(0x1000,false,pid); // PROCESS_QUERY_LIMITED_INFORMATION
        if(h==IntPtr.Zero)return false;
        try{
            var id=new StringBuilder(257);uint len=257;
            return GetApplicationUserModelId(h,ref len,id)==0 && id.ToString()==AppId;
        }finally{CloseHandle(h);}
    }
    internal static int Pid(IntPtr w){
        int pid; GetWindowThreadProcessId(w,out pid);return pid;
    }
    internal static bool Available(IntPtr w){
        if(w==IntPtr.Zero||!IsWindowVisible(w)||IsIconic(w))return false;
        int cloak;
        return DwmGetWindowAttribute(w,14,out cloak,4)!=0 || cloak==0;
    }
    // Keep the identity of windows for as long as they exist. Do not retain history.
    static Dictionary<IntPtr,int> known=new Dictionary<IntPtr,int>();
    internal static Dictionary<IntPtr,int> Scan(){
        var visible=new Dictionary<IntPtr,int>();
        var cache=new Dictionary<IntPtr,int>();
        var name=new StringBuilder(96);
        bool ok=EnumWindows(delegate(IntPtr w, IntPtr unused){
            if(!IsWindowVisible(w) || GetWindow(w,4)!=IntPtr.Zero)return true;
            int style=GetWindowLong(w,-16),ex=GetWindowLong(w,-20);
            // Reject owned dialogs, tool palettes and non-resizable popups. Include minimized frames.
            if((ex&0x80)!=0||(style&0x40000000)!=0||(style&0x20000)==0||(style&0x40000)==0)return true;
            int pid=Pid(w),old;
            if(pid<=0)return true;
            if(known.TryGetValue(w,out old)&&Math.Abs(old)==pid){
                cache[w]=old;if(old>0)visible[w]=pid;return true;
            }
            name.Clear();
            bool match=GetClassName(w,name,name.Capacity)!=0 && name.ToString()=="Chrome_WidgetWin_1" && IsApp(pid);
            cache[w]=match?pid:-pid;
            if(match)visible[w]=pid;
            return true;
        },IntPtr.Zero);
        if(!ok)return null;
        known=cache;
        return visible;
    }
    internal static bool IsNew(int pid){
        try { using(var process=Process.GetProcessById(pid)){
            double age=(DateTime.Now-process.StartTime).TotalSeconds;return age>=0 && age<24;
        }}catch{return false;}
    }
}

// Only a fresh top-level window or a prior hidden-to-visible transition can qualify.
// Being iconic, covered, on another desktop, or out of focus never removes a frame.
internal sealed class OpenGate {
    sealed class Seen {
        public int pid;
        public long until;
        public Seen(int id,long deadline){pid=id;until=deadline;}
    }
    readonly Dictionary<IntPtr,Seen> seen=new Dictionary<IntPtr,Seen>();
    readonly List<IntPtr> gone=new List<IntPtr>();
    bool initialized;
    internal bool Tracked(IntPtr w){return seen.ContainsKey(w);}
    internal int Visible {get {return seen.Count;}}
    internal IntPtr Update(long now, Dictionary<IntPtr,int> visible,IntPtr foreground,
                           bool suppress,bool loginOpening,Predicate<IntPtr> minimized){
        if(visible==null)return IntPtr.Zero;
        gone.Clear();
        foreach(var w in seen.Keys)if(!visible.ContainsKey(w))gone.Add(w);
        foreach(var w in gone)seen.Remove(w);
        IntPtr play=IntPtr.Zero;
        foreach(var pair in visible){
            Seen old;
            if(!seen.TryGetValue(pair.Key,out old)||old.pid!=pair.Value){
                bool fresh=initialized||(loginOpening && pair.Key==foreground);
                seen[pair.Key]=old=new Seen(pair.Value,fresh?now+1400:-1);
            }
            if(suppress||minimized(pair.Key)||old.until<now){old.until=-1;continue;}
            if(pair.Key==foreground){play=pair.Key;old.until=-1;}
        }
        if(play!=IntPtr.Zero)foreach(var item in seen.Values)item.until=-1;
        initialized=true;
        return play;
    }
}
