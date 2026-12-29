using System;
using System.Diagnostics;
using System.Collections.Generic;
using System.IO;
using System.Windows;
using System.Windows.Threading;

internal static class Verify {
    static int tests;
    [System.Runtime.InteropServices.DllImport("user32.dll",CharSet=System.Runtime.InteropServices.CharSet.Unicode)]
    static extern IntPtr FindWindow(string cls,string name);
    [System.Runtime.InteropServices.DllImport("user32.dll")]
    static extern IntPtr GetWindow(IntPtr w,int cmd);
    static void CheckScreen(){
        var screen=System.Windows.Forms.Screen.PrimaryScreen;
        var taskbar=FindWindow("Shell_TrayWnd",null);
        var small=new System.Drawing.Rectangle(screen.Bounds.X+10,screen.Bounds.Y+10,640,360);
        Console.WriteLine("display="+screen.Bounds+" work="+screen.WorkingArea);
        Check(Bounds.FullScreen(screen.WorkingArea)==screen.Bounds,"working area expanded");
        Check(Bounds.FullScreen(small)==screen.Bounds,"small client expanded");
        using(var surface=new Surface()){
            surface.ProbeOnDisplay=true;
            surface.win.Opacity=0;
            surface.Present(screen.WorkingArea);
            surface.Place(small,true);
            var actual=Bounds.Get(surface.handle);
            Console.WriteLine("transparent probe="+actual);
            Check(actual==screen.Bounds,"physical screen edges match");
            var current=taskbar;
            for(int i=0;i<4096&&current!=IntPtr.Zero&&current!=surface.handle;i++)
                current=GetWindow(current,3); // GW_HWNDPREV
            Check(current==surface.handle,"splash above Windows taskbar");
        }
    }
    static void Check(bool ok,string description){
        if(!ok)throw new Exception("Failed: "+description);
        ++tests;Console.WriteLine("ok "+description);
    }
    static void Transitions(){
        var g=new OpenGate();
        var h=new IntPtr(8801);var z=IntPtr.Zero;
        var a=new Dictionary<IntPtr,int>{{h,1}};
        var hidden=new Dictionary<IntPtr,int>();
        Predicate<IntPtr> normal=delegate{return false;};
        Predicate<IntPtr> mini=delegate{return true;};
        Check(g.Update(0,a,h,false,false,normal)==z,"leave current client alone");
        Check(g.Update(200,a,z,false,false,normal)==z&&g.Update(400,a,h,false,false,normal)==z,"alt-tab does not play");
        Check(g.Update(600,a,z,false,false,mini)==z&&g.Update(800,a,h,false,false,normal)==z,"restore does not play");
        Check(g.Update(1000,hidden,z,false,false,normal)==z&&g.Update(1200,a,h,false,false,normal)==h,"reopen a hidden window");
        Check(g.Update(1450,a,h,false,false,normal)==z,"one playback only");
        Check(g.Update(1700,null,z,false,false,normal)==z&&g.Update(1900,a,h,false,false,normal)==z,"failed scan does not rearm");
        g.Update(2100,hidden,z,false,false,normal);
        Check(g.Update(2300,a,h,true,false,normal)==z&&g.Update(2500,a,h,false,false,normal)==z,"suppressed while launcher or pause is active");
        g.Update(2700,hidden,z,false,false,normal);
        Check(g.Update(2900,a,z,false,false,mini)==z&&g.Update(3100,a,h,false,false,normal)==z,"background minimized start");
        g.Update(3300,hidden,z,false,false,normal);
        Check(g.Update(3500,a,z,false,false,normal)==z&&g.Update(5100,a,h,false,false,normal)==z,"background start expires");
        a[h]=2;
        Check(g.Update(5300,a,h,false,false,normal)==h,"new process reusing handle");
        g.Update(5500,hidden,z,false,false,normal);
        Check(g.Update(5700,a,z,false,false,normal)==z&&g.Update(5900,a,h,false,false,normal)==h,"new window becomes foreground a moment later");
        var other=new IntPtr(173);
        a[other]=2;
        Check(g.Update(6200,a,other,false,false,normal)==other&&g.Update(6550,a,h,false,false,normal)==z,"second window once, switching back ignored");
        Check(new OpenGate().Update(0,a,h,false,true,normal)==h,"foreground cold open during sign in");
        var x=new OpenGate();
        x.Update(0,hidden,z,false,false,normal);
        Check(x.Update(120,a,h,false,false,normal)==h,"normal new launch");
    }
    static void Playback(Clips c,int mode){
        int i=c.Choose();Check(i>=0,"available media");
        Check(!AppWindows.LauncherOpen(),"no manual splash active");
        var loop=new DispatcherFrame();
        var watch=Stopwatch.StartNew();
        bool finished=false;
        var splash=new Splash(new Surface(),IntPtr.Zero,0,c,i,true,delegate{finished=true;loop.Continue=false;},mode==0);
        var timer=new DispatcherTimer {Interval=TimeSpan.FromMilliseconds(80)};
        timer.Tick+=delegate{
            if(watch.ElapsedMilliseconds>17500)throw new Exception("timeout");
            if(watch.ElapsedMilliseconds>900&&mode!=0)splash.Skip(mode==1);
        };
        timer.Start();splash.Show();
        if(!finished)Check(AppWindows.LauncherOpen(),"manual launcher interlock");
        Dispatcher.PushFrame(loop);timer.Stop();
        if(mode==0){
            Console.WriteLine("ShownFirst="+splash.ShownFirst+" layered="+splash.Layered+" Fade steps "+splash.Steps+" started at "+splash.HandoffStart);
            Check(splash.ShownFirst&&splash.Steps>=4&&splash.Layered&&splash.HandoffStart>=11400,"opening and live fade");
            Check(splash.checkedFilm&&splash.checkedFade,"checked both playback and dissolve");
            Check(splash.checkedMark,"uncropped logo centered before hold");
        }
        Check(finished&&!AppWindows.LauncherOpen(),"window and lock released");
        Check(mode!=0||watch.Elapsed.TotalSeconds>=11.7,"complete playback or deliberate skip");
        Check(c.Choose()==(mode==2?i:(i+1)%3),"correct nickname after "+new[]{"end","skip","cancel"}[mode]);
    }
    [STAThread] public static int Main(string[] args){
        try {
            if(args.Length!=1||!File.Exists(Path.Combine(args[0],"test-only.flag")))return 3;
            Transitions();
            var actual=AppWindows.Scan();Console.WriteLine("Detected "+(actual==null?-1:actual.Count)+" real main window(s).");
            var app=new Application{ShutdownMode=ShutdownMode.OnExplicitShutdown};
            CheckScreen();
            var clips=new Clips(args[0]);
            Surrogate.Check(null);
            using(var dummy=new Surrogate()){
                Splash.Pretend=delegate{return dummy.Open();};
                Playback(clips,2);Playback(clips,1);Playback(clips,0);
            }
            app.Shutdown();
            Console.WriteLine("Verified "+tests+" checks.");return 0;
        }catch(Exception e){Console.Error.WriteLine(e);return 1;}
    }
}
