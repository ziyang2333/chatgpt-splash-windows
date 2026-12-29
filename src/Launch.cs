using System;
using System.Runtime.InteropServices;
using System.Threading;
using System.Diagnostics;
using System.Windows;

internal static class Launch {
    [ComImport, Guid("45BA127D-10A8-46EA-8AB7-56EA9078943C")]
    private class AppActivator {}
    [ComImport, Guid("2E941141-7F97-4756-BA1D-9DECDE894A3D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IApplicationActivationManager {
        [PreserveSig] int ActivateApplication([MarshalAs(UnmanagedType.LPWStr)]string app,
            [MarshalAs(UnmanagedType.LPWStr)]string args,uint options,out uint pid);
    }
    internal static int Activate(){
#if VERIFY
        throw new InvalidOperationException("Test must use the surrogate, never the installed app.");
#else
        try {
            var activator=(IApplicationActivationManager)new AppActivator();
            try{
                uint pid;
                int hr=activator.ActivateApplication(AppWindows.AppId,null,0,out pid);
                return hr<0?hr:0;
            }finally{Marshal.FinalReleaseComObject(activator);}
        }catch(Exception e){return e.HResult;}
#endif
    }
    internal static int Report(int result){
        if(result==0)return 0;
        MessageBox.Show("Windows 没能打开 ChatGPT。请从开始菜单打开原客户端。\n\n错误代码 0x"+result.ToString("X8"),"轨道晨曦",MessageBoxButton.OK,MessageBoxImage.Information);
        return 30;
    }
    internal static bool Flag(string name){
        try { using(var f=EventWaitHandle.OpenExisting(OrbitTray.Tag+name))return f.WaitOne(0); }
        catch(WaitHandleCannotBeOpenedException){return false;}
    }
    internal static int Preview(){
        var clips=new Clips(Clips.Root);int index=clips.Choose();
        if(index<0){MessageBox.Show("请先用 editor.html 导出 media\\intro.mp4。","轨道晨曦");return 3;}
        var app=new Application{ShutdownMode=ShutdownMode.OnExplicitShutdown};
        var show=new Splash(new Surface(),IntPtr.Zero,0,clips,index,false,delegate{
            app.Dispatcher.BeginInvoke(new Action(delegate{app.Shutdown();}));
        },false,true);
        show.Show();app.Run();return 0;
    }
    internal static int Direct(){
        if(AppWindows.LauncherOpen())return 0;
        var current=AppWindows.Scan();
        var clips=new Clips(Clips.Root);
        int idx=clips.Choose();
        // Treat a minimized window as already open; ordinary switches must be instant.
        if((current!=null&&current.Count>0)||idx<0||Flag("Paused"))return Report(Activate());
        Splash splash=null;
        try{
            var app=new Application{ShutdownMode=ShutdownMode.OnExplicitShutdown};
            var surface=new Surface();
            splash=new Splash(surface,IntPtr.Zero,0,clips,idx,Flag("Muted"),delegate{
                app.Dispatcher.BeginInvoke(new Action(delegate{app.Shutdown();}));
            },true);
            splash.Show();app.Run();
            if(splash.ActivationCode.HasValue)return Report(splash.ActivationCode.Value);
            if(splash.NeedsFallback)return Report(Activate());
            return 0;
        }catch{
            if(splash!=null&&splash.Requested)return 32;
            return Report(Activate());
        }
    }
}
