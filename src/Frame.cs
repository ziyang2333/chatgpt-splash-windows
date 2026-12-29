using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Media;
using System.Windows.Interop;
using System.Windows.Controls;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using Forms=System.Windows.Forms;
using Box=System.Drawing.Rectangle;

internal static class Bounds {
    [StructLayout(LayoutKind.Sequential)] struct RECT { public int L,T,R,B; }
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr w,out RECT r);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr w,int key,out RECT r,int size);
    [DllImport("dwmapi.dll")] internal static extern int DwmSetWindowAttribute(IntPtr w,int key,ref int data,int size);
    internal static Box Get(IntPtr w){
        RECT r;
        if(w==IntPtr.Zero||!AppWindows.Available(w))return Box.Empty;
        if(DwmGetWindowAttribute(w,9,out r,16)!=0&&!GetWindowRect(w,out r))return Box.Empty;
        if(r.R-r.L<256 || r.B-r.T<144 || r.R-r.L>32767 || r.B-r.T>32767)return Box.Empty;
        return Box.FromLTRB(r.L,r.T,r.R,r.B);
    }
    // Save just the last observed outer rectangle for the direct launch path.
    static readonly string record=Path.Combine(Clips.Root,"frame.txt");
    static Box last;
    internal static void Remember(Box r){
        if(r.IsEmpty||r==last)return; last=r;
#if !VERIFY
        try{
            if(File.Exists(record)&&(File.GetAttributes(record)&FileAttributes.ReparsePoint)!=0)return;
            File.WriteAllText(record,String.Format("{0} {1} {2} {3}",r.X,r.Y,r.Width,r.Height));
        }catch(IOException){}catch(UnauthorizedAccessException){}
#endif
    }
    // The client selects a monitor. Its size never limits the splash.
    internal static Box FullScreen(Box hint){
        return (hint.IsEmpty ? Forms.Screen.FromPoint(Forms.Cursor.Position)
                             : Forms.Screen.FromRectangle(hint)).Bounds;
    }
    internal static Box Predicted(){
        try{
            string[] v=File.ReadAllText(record).Trim().Split(' ');
            if(v.Length==4){
                var box=new Box(int.Parse(v[0]),int.Parse(v[1]),int.Parse(v[2]),int.Parse(v[3]));
                if(box.Width>=320&&box.Height>=200&&box.Width<16384&&box.Height<16384){
                    Box screen=FullScreen(box);
                    if(screen.IntersectsWith(box))return screen;
                }
            }
        }catch{}
        return FullScreen(Box.Empty);
    }
}

// Prepare the compositor surface while the tray is idle, never the audio device.
// A single native WPF surface carries the movie and holds its exact last frame.
internal sealed class Surface : IDisposable {
    internal readonly MediaElement movie;
    internal readonly Window win;
    internal readonly IntPtr handle;
    readonly Image logo;
    readonly Grid layers;
    Box placed;
    internal bool closed;
    static ImageSource last;
    public Surface(){
        if(last==null){
            using(var f=typeof(Surface).Assembly.GetManifestResourceStream("End.png")){
                var im=new BitmapImage();im.BeginInit();im.CacheOption=BitmapCacheOption.OnLoad;
                im.StreamSource=f;im.EndInit();im.Freeze();last=im;
            }
        }
        movie=new MediaElement{LoadedBehavior=MediaState.Manual,UnloadedBehavior=MediaState.Close,
            Stretch=Stretch.Uniform,Focusable=false,IsMuted=true};
        logo=new Image{Source=last,Stretch=Stretch.Uniform,Visibility=Visibility.Hidden};
        layers=new Grid{Background=Brushes.Black,ClipToBounds=true};
        layers.Children.Add(movie);layers.Children.Add(logo);
        win=new Window{Title="轨道晨曦 · ChatGPT",WindowStyle=WindowStyle.None,ResizeMode=ResizeMode.NoResize,
          ShowInTaskbar=false,ShowActivated=true,Topmost=true,WindowStartupLocation=WindowStartupLocation.Manual,
          AllowsTransparency=true,Background=Brushes.Transparent,Content=layers,Cursor=System.Windows.Input.Cursors.None,
          Left=-30000,Top=-30000,Width=640,Height=360};
#if VERIFY
        win.ShowActivated=false;
#endif
        win.Closed+=delegate{closed=true;};
        handle=new WindowInteropHelper(win).EnsureHandle();

        int yes=1; Bounds.DwmSetWindowAttribute(handle,3,ref yes,4);
    }
    public bool SetAlpha(byte alpha){
        layers.Opacity=alpha/255.0;
        return win.AllowsTransparency && Math.Abs(layers.Opacity*255-alpha)<.01;
    }
#if VERIFY
    internal bool ProbeOnDisplay;
    internal void CheckPixels(string point){
        var actual=Bounds.Get(handle);
        Console.WriteLine(point+" window="+actual+" monitor="+placed);
        if(actual.Size!=placed.Size||placed!=Bounds.FullScreen(placed))throw new Exception("Splash shrank during "+point);
        if(movie.NaturalVideoWidth<1280||movie.NaturalVideoHeight<720)throw new Exception("Wrong movie size");
        if(movie.Stretch!=Stretch.Uniform||logo.Stretch!=Stretch.Uniform)throw new Exception("Unexpected cropping");
        var visual=new DrawingVisual();
        using(var dc=visual.RenderOpen()){
            dc.DrawRectangle(new VisualBrush(layers),null,new Rect(0,0,640,400));
        }
        var view=new RenderTargetBitmap(640,400,96,96,PixelFormats.Pbgra32);
        view.Render(visual);
        byte[] buf=new byte[640*400*4];view.CopyPixels(buf,640*4,0);
        int high=0,peak=0,x0=640,y0=400,x1=0,y1=0;
        for(int n=0;n<buf.Length;n+=4){
            if(buf[n]+buf[n+1]+buf[n+2]>1.5*buf[n+3]){
                high++;int x=(n/4)%640,y=n/2560;
                x0=Math.Min(x,x0);x1=Math.Max(x,x1);y0=Math.Min(y,y0);y1=Math.Max(y,y1);
            }
            peak=Math.Max(peak,(int)buf[n+3]);
        }
        if(point!="film"){
            Console.WriteLine("logo center: "+(x0+x1+1)*.5+", "+(y0+y1+1)*.5);
            if(Math.Abs(x0+x1-639)>1||Math.Abs(y0+y1-399)>1||x1-x0<27||x1-x0>48)
                throw new Exception("Logo off-center or zoomed");
        }
        Console.WriteLine(point+" bright="+high+" alpha="+peak);
        if(high<10|| (point=="fade" && (peak>245 || peak<5)))throw new Exception("No rendered image or no opacity change");
    }
#endif
    public void Place(Box box,bool force){
        if(closed)return;
        box=Bounds.FullScreen(box);
        if(!force&&placed==box)return;
        placed=box;
        // The native movie and hold frame share an uncropped, centered viewport.
        movie.Stretch=logo.Stretch=Stretch.Uniform;
#if VERIFY
        if(!ProbeOnDisplay)box=new Box(-24000,-23000,box.Width,box.Height);
#endif
        // HWND_TOPMOST and SWP_NOACTIVATE. Leave Explorer and client windows alone.
        if(!AppWindows.SetWindowPos(handle,new IntPtr(-1),box.Left,box.Top,box.Width,box.Height,0x10))
            throw new InvalidOperationException("Cannot position the splash.");
    }
    public void Present(Box box){
        Place(box,true);
        win.Show();
        SetAlpha(255);
        Place(box,true);
    }
    public void Hold(){
        if(movie.NaturalVideoWidth*9==movie.NaturalVideoHeight*16){
            // The editor exports the central 1440 rows for all 16:9 presets.
            logo.Source=new CroppedBitmap((BitmapSource)last,new Int32Rect(0,80,2560,1440));
        }
        layers.Background=new SolidColorBrush(Color.FromRgb(16,17,19));
        logo.Visibility=Visibility.Visible;
    }
    public void Dispose(){
        movie.IsMuted=true;movie.Close();
        if(!closed)win.Close();
    }
}

// Asynchronous Win32 accessibility notifications. Only top-level window/foreground
// changes are relevant. No in-process DLL, input events, names or text are read.
internal sealed class Signals : IDisposable {
    delegate void Notice(IntPtr h,uint kind,IntPtr w,int obj,int child,uint tid,uint time);
    [DllImport("user32.dll")] static extern IntPtr SetWinEventHook(uint a,uint b,IntPtr module,Notice handler,uint pid,uint tid,uint flags);
    [DllImport("user32.dll")] static extern bool UnhookWinEvent(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr w,uint ga);
    readonly Notice callback;
    readonly IntPtr focus,visibility;
    readonly Dispatcher ui;
    readonly Action notify;
    readonly Func<IntPtr,bool> tracked;
    bool posted,closed;
    public bool Ready {get{return focus!=IntPtr.Zero&&visibility!=IntPtr.Zero;}}
    public Signals(Action refresh,Func<IntPtr,bool> known){
        ui=Dispatcher.CurrentDispatcher;notify=refresh;tracked=known;
        callback=Wake;
        const uint outOfContextSkipOwnProcess=2;
        focus=SetWinEventHook(3,3,IntPtr.Zero,callback,0,0,outOfContextSkipOwnProcess);
        visibility=SetWinEventHook(0x8001,0x8003,IntPtr.Zero,callback,0,0,outOfContextSkipOwnProcess);
    }
    void Wake(IntPtr h,uint kind,IntPtr w,int obj,int child,uint tid,uint time){
        if(posted||closed||w==IntPtr.Zero||obj!=0||child!=0)return;
        try{
            if(kind==0x8001||kind==0x8003){
                if(!tracked(w))return;
            }else if(kind!=3 && (GetAncestor(w,2)!=w||AppWindows.GetForegroundWindow()!=w))return;
            posted=true;
            ui.BeginInvoke(DispatcherPriority.Send,new Action(delegate{
                posted=false;if(!closed)notify();
            }));
        }catch{posted=false;}
    }
    public void Dispose(){
        closed=true;
        if(focus!=IntPtr.Zero)UnhookWinEvent(focus);
        if(visibility!=IntPtr.Zero)UnhookWinEvent(visibility);
        GC.KeepAlive(callback);
    }
}
