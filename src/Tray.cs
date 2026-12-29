using System;
using System.IO;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Threading;
using System.Windows.Threading;
using Forms=System.Windows.Forms;
using WPF=System.Windows;
[assembly:System.Reflection.AssemblyTitle("轨道晨曦 · ChatGPT 自动开屏")]
[assembly:System.Reflection.AssemblyDescription("仅在 Windows 上新打开 ChatGPT 主窗口时播放本地动画")]
[assembly:System.Reflection.AssemblyVersion("1.0.0.0")]

internal sealed class OrbitTray : IDisposable {
    internal const string Tag=@"Local\OrbitDawn.Public.v1.";
    readonly EventWaitHandle ping=new EventWaitHandle(false,EventResetMode.AutoReset,Tag+"Check");
    readonly EventWaitHandle pong=new EventWaitHandle(false,EventResetMode.AutoReset,Tag+"Ready");
    readonly EventWaitHandle quit=new EventWaitHandle(false,EventResetMode.AutoReset,Tag+"Exit");
    readonly DispatcherTimer timer=new DispatcherTimer{Interval=TimeSpan.FromMilliseconds(160)};
    readonly Stopwatch time=Stopwatch.StartNew();
    readonly OpenGate gate=new OpenGate();
    readonly Clips clips=new Clips(Clips.Root);
    readonly Forms.NotifyIcon icon=new Forms.NotifyIcon();
    readonly Forms.ContextMenuStrip menu=new Forms.ContextMenuStrip();
    readonly Icon art=Icon.ExtractAssociatedIcon(Startup.Exe);
    readonly Forms.ToolStripMenuItem pause=new Forms.ToolStripMenuItem("暂停自动开屏");
    readonly Forms.ToolStripMenuItem mute=new Forms.ToolStripMenuItem("本次运行静音");
    readonly Forms.ToolStripMenuItem login=new Forms.ToolStripMenuItem("随 Windows 登录启动");
    Signals signals;
    Surface prepared;
    readonly EventWaitHandle quiet=new EventWaitHandle(false,EventResetMode.ManualReset,Tag+"Muted");
    readonly EventWaitHandle disabled=new EventWaitHandle(false,EventResetMode.ManualReset,Tag+"Paused");
    readonly EventWaitHandle fast=new EventWaitHandle(false,EventResetMode.ManualReset,Tag+"Fast");
    void Prepare(){
        if(disposed||prepared!=null||splash!=null)return;
        try{ prepared=new Surface(); }catch{}
    }
    void Refresh(){
        if(disposed)return;
        try{ Scan(false); }catch{if(splash!=null)splash.Stop(false);}
    }
    Splash splash;
    bool initial,paused,disposed,manual;
    long suppressThrough=-1;
    void NotifyError(string msg){
        icon.ShowBalloonTip(4500,"轨道晨曦",msg,Forms.ToolTipIcon.Warning);
    }
    internal OrbitTray(bool atLogin){
        initial=atLogin;
        var title=new Forms.ToolStripMenuItem("轨道晨曦   ·   ChatGPT"){Enabled=false};
        menu.ShowImageMargin=true;
        menu.Items.Add(title);menu.Items.Add(new Forms.ToolStripSeparator());
        menu.Items.Add(pause);menu.Items.Add(mute);menu.Items.Add(login);
        menu.Items.Add(new Forms.ToolStripSeparator());
        menu.Items.Add("退出本次运行",null,delegate{Exit();});
        menu.Items.Add("取消登录启动并退出",null,delegate{
            try{Startup.Set(false);Exit();}catch(Exception e){NotifyError(e.Message);}
        });
        menu.Opening+=delegate{
            try{login.Checked=Startup.Enabled();}catch{login.Checked=false;}
        };
        login.Click+=delegate{
            try{Startup.Set(!Startup.Enabled());login.Checked=Startup.Enabled();}
            catch(Exception e){NotifyError(e.Message);}
        };
        pause.Click+=delegate{
            paused=!paused;if(paused)disabled.Set();else disabled.Reset();
            pause.Text=paused?"恢复自动开屏":"暂停自动开屏";
            icon.Text=paused?"轨道晨曦 · 已暂停":"轨道晨曦 · ChatGPT 自动开屏";
            if(paused&&splash!=null)splash.Stop(false);
            Scan(true);
        };
        mute.CheckOnClick=true;
        mute.CheckedChanged+=delegate{if(mute.Checked)quiet.Set();else quiet.Reset();};
        icon.DoubleClick+=delegate{if(splash==null)Process.Start(Startup.Exe,"--open");};
        icon.Text="轨道晨曦 · ChatGPT 自动开屏";icon.Icon=art;icon.ContextMenuStrip=menu;icon.Visible=true;
        Scan(false);
        signals=new Signals(Refresh,gate.Tracked);
        if(signals.Ready)fast.Set();
        Prepare();
        timer.Tick+=delegate{
            if(quit.WaitOne(0)){Exit();return;}
            try{Scan(false);}catch{if(splash!=null)splash.Stop(false);}
            if(ping.WaitOne(0))pong.Set();
        };
        timer.Start();
    }
    void Scan(bool skip){
        long now=time.ElapsedMilliseconds;
        var windows=AppWindows.Scan();
        var fg=AppWindows.GetForegroundWindow();
        if(windows==null)return;
        bool foreground=windows.ContainsKey(fg)&&AppWindows.Available(fg);
        bool freshAtLogin=initial&&foreground&&AppWindows.IsNew(windows[fg]);
        initial=false;
        // A manually played pre-launch splash already covers the next activation.
        bool external=splash==null&&AppWindows.LauncherOpen();
        if(manual&&!external)suppressThrough=now+6000;
        manual=external;
        bool blocked=skip||paused||external||now<suppressThrough||splash!=null;
        IntPtr target=gate.Update(now,windows,foreground?fg:IntPtr.Zero,blocked,freshAtLogin,AppWindows.IsIconic);
        if(!external&&foreground&&suppressThrough>now)suppressThrough=-1;
        if(target==IntPtr.Zero){
            if(foreground&&splash==null&&!blocked)Bounds.Remember(Bounds.Get(fg));
            return;
        }
        int idx=clips.Choose();
        if(idx<0){NotifyError("找不到开屏视频。请检查程序旁边的 media 文件夹。");return;}
        Surface surface=prepared??new Surface();prepared=null;
        splash=new Splash(surface,target,windows[target],clips,idx,mute.Checked,delegate{
            splash=null;
            Dispatcher.CurrentDispatcher.BeginInvoke(DispatcherPriority.ApplicationIdle,new Action(Prepare));
        },false);
        splash.Show();
    }
    void Exit(){
        timer.Stop();if(splash!=null)splash.Stop(false);
        icon.Visible=false;WPF.Application.Current.Shutdown();
    }
    public void Dispose(){
        if(disposed)return;disposed=true;
        timer.Stop();if(splash!=null)splash.Stop(false);
        icon.Visible=false;icon.Dispose();menu.Dispose();art.Dispose();
        if(signals!=null)signals.Dispose();
        if(prepared!=null)prepared.Dispose();
        disabled.Dispose();quiet.Dispose();fast.Dispose();
        ping.Dispose();pong.Dispose();quit.Dispose();
    }
    static int Status(){
        var all=AppWindows.Scan();
        int total=0,mini=0;
        if(all!=null){total=all.Count;foreach(var w in all.Keys)if(AppWindows.IsIconic(w))mini++;}
        Console.WriteLine("mainWindows={0} minimized={1} mediaIndex={2} login={3}",total,mini,new Clips(Clips.Root).Choose(),Startup.Enabled());
        try {
            using(var q=EventWaitHandle.OpenExisting(Tag+"Check"))
            using(var answer=EventWaitHandle.OpenExisting(Tag+"Ready")){
                answer.Reset();q.Set();bool ready=answer.WaitOne(3000);
                Console.WriteLine("trayReady="+ready+" eventDriven="+Launch.Flag("Fast")+" muted="+Launch.Flag("Muted")+" paused="+Launch.Flag("Paused"));return ready?0:22;
            }
        }catch(WaitHandleCannotBeOpenedException){Console.WriteLine("trayReady=False");return 21;}
    }
    [STAThread] public static int Main(string[] args){
        try {
            string arg=args.Length==0?"":args[0];
            if(args.Length>1)return 2;
            if(arg=="--open")return Launch.Direct();
            if(arg=="--preview")return Launch.Preview();
            if(arg=="--shortcut"){
                try{Startup.Desktop();WPF.MessageBox.Show("已创建桌面快捷方式。","轨道晨曦");return 0;}
                catch(Exception e){WPF.MessageBox.Show(e.Message,"轨道晨曦");return 1;}
            }
            if(arg=="--status")return Status();
            if(arg=="--enable-login"){Startup.Set(true);return 0;}
            if(arg=="--disable-login"){Startup.Set(false);return 0;}
            if(arg=="--exit"){
                try{using(var e=EventWaitHandle.OpenExisting(Tag+"Exit"))e.Set();}
                catch(WaitHandleCannotBeOpenedException){}
                return 0;
            }
            if(arg!=""&&arg!="--login")return 2;
            bool first;
            using(var one=new Mutex(true,Tag+"UserTray",out first)){
                if(!first)return 0;
                try{
                    var app=new WPF.Application{ShutdownMode=WPF.ShutdownMode.OnExplicitShutdown};
                    using(var tray=new OrbitTray(arg=="--login")){
                        app.SessionEnding+=delegate{tray.Dispose();};
                        return app.Run();
                    }
                }finally{one.ReleaseMutex();}
            }
        }catch(Exception e){Console.Error.WriteLine(e);return 31;}
    }
}
