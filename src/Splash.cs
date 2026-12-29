using System;
using System.Windows;
using System.Windows.Input;
using System.Windows.Threading;
using System.Windows.Controls;
using System.Threading;
using System.Diagnostics;
using Box=System.Drawing.Rectangle;

internal sealed class Splash {
    readonly Surface frame;
    readonly Window win;
    readonly MediaElement movie;
    readonly DispatcherTimer guard=new DispatcherTimer(DispatcherPriority.Normal){Interval=TimeSpan.FromMilliseconds(40)};
    readonly Stopwatch wall=new Stopwatch(), dissolve=new Stopwatch(), stable=new Stopwatch();
    readonly bool lead,preview;
    readonly Clips clips;
    readonly int index;
    readonly Action done;
    IntPtr target;
#if !VERIFY
    IntPtr previousFocus;
#endif
    int pid;
    Box last;
    Mutex owner;
    bool stopped,opened,leaving,ending,held,blend;
    long skippingAt,requestAt;
    double baseVolume;
    internal bool NeedsFallback,Requested;
    internal int? ActivationCode;
#if VERIFY
    internal static Func<IntPtr> Pretend;
    internal int Steps;
    internal bool ShownFirst,Layered=true,checkedFilm,checkedMark,checkedFade;
    internal long HandoffStart=-1;
#endif
    internal Splash(Surface surface,IntPtr client,int process,Clips files,int slot,bool muted,Action complete,bool launch,bool previewOnly=false){
        preview=previewOnly;
        frame=surface;win=frame.win;movie=frame.movie;
        clips=files;index=slot;target=client;pid=process;done=complete;lead=launch;
        movie.IsMuted=muted;
#if VERIFY
        movie.IsMuted=true;
#endif
        win.Closed+=delegate{Stop(false);};
        win.PreviewKeyDown+=delegate(object sender,KeyEventArgs ev){
            if(ev.Key==Key.M){ev.Handled=true;if(!ev.IsRepeat&&!leaving)movie.IsMuted=!movie.IsMuted;}
            if(ev.Key==Key.Escape){ev.Handled=true;Skip(false);}
            if(ev.Key==Key.Space||ev.Key==Key.Enter){ev.Handled=true;Skip(true);}
        };
        win.PreviewMouseLeftButtonDown+=delegate(object sender,MouseButtonEventArgs ev){ev.Handled=true;Skip(true);};
        movie.MediaFailed+=delegate{Failure();};
        movie.MediaOpened+=delegate{
            if(stopped)return;
            if(movie.NaturalVideoWidth==0||movie.NaturalVideoHeight==0){Failure();return;}
            opened=true;
        };
        movie.MediaEnded+=delegate{
            if(stopped)return;
            ending=true;Hold();
        };
        guard.Tick+=delegate{try{Tick();}catch(Exception e){Console.Error.WriteLine(e.Message);Failure();}};
    }
    void Failure(){
        if(stopped)return;
        if(lead&&!Requested)NeedsFallback=true;
        Stop(false);
    }
    internal void Show(){
        bool first;
        owner=new Mutex(true,AppWindows.IntroLock,out first);
        if(!first){owner.Dispose();owner=null;Stop(false);return;}
        try{
#if !VERIFY
            if(!preview&&!lead&&(!AppWindows.Available(target)||AppWindows.GetForegroundWindow()!=target||
               AppWindows.Pid(target)!=pid||!AppWindows.IsApp(pid))){Stop(false);return;}
#endif
            last=(lead||preview)?Bounds.Predicted():Bounds.Get(target);
            if(last.IsEmpty)last=System.Windows.Forms.Screen.FromHandle(target).Bounds;
            frame.Present(last);
            if(stopped)return;
            wall.Start();guard.Start();
            movie.Source=new Uri(clips.Clip(index),UriKind.Absolute);movie.Play();
        }catch(Exception e){Console.Error.WriteLine(e.Message);Failure();}
    }
    void BeginClient(){
        if(Requested||!lead||stopped)return;
        Requested=true;requestAt=wall.ElapsedMilliseconds;
#if VERIFY
        ShownFirst=win.IsVisible&&wall.ElapsedMilliseconds>=250;
        target=Pretend();pid=AppWindows.Pid(target);ActivationCode=0;
#else
        var dispatcher=win.Dispatcher;
        // The system launch may block during a client cold start. Keep it off the rendering thread.
        ThreadPool.QueueUserWorkItem(delegate{
            int code=Launch.Activate();
            if(!dispatcher.HasShutdownStarted)dispatcher.BeginInvoke(new Action(delegate{
                if(stopped)return;
                ActivationCode=code;
                if(code!=0)Stop(false);
            }));
        });
#endif
    }
    void Hold(){
        if(!held){held=true;frame.Hold();}
    }
    bool Track(){
        if(preview){
            if(wall.ElapsedMilliseconds>450&&AppWindows.GetForegroundWindow()!=frame.handle){Stop(false);return false;}
            return true;
        }
        bool raise=false;
#if VERIFY
        if(!lead&&target==IntPtr.Zero)return true;
#else
        IntPtr fg=AppWindows.GetForegroundWindow();
        var changed=previousFocus!=fg;
        previousFocus=fg;
        if(lead&&Requested&&target==IntPtr.Zero){
            var candidates=AppWindows.Scan();
            if(candidates!=null){
                if(candidates.ContainsKey(fg)&&AppWindows.Available(fg)){
                    target=fg;pid=candidates[fg];
                }else if(fg==frame.handle){
                    foreach(var p in candidates)if(AppWindows.Available(p.Key)){target=p.Key;pid=p.Value;break;}
                }
            }
        }
        raise=changed&&fg==target;
        if(fg!=frame.handle&&fg!=target&&fg!=IntPtr.Zero&&wall.ElapsedMilliseconds>240){
            // Never keep covering a different program after the user has switched.
            if(!lead||!Requested||target!=IntPtr.Zero||wall.ElapsedMilliseconds-requestAt>1100){
                Stop(false);return false;
            }
        }
#endif
        if(target==IntPtr.Zero)return false;
        if(!AppWindows.Available(target)||pid!=AppWindows.Pid(target)){
            Stop(false);return false;
        }
        var area=Bounds.Get(target);
        if(area.IsEmpty){stable.Reset();return false;}
        if(area!=last||raise)frame.Place(area,raise);
        if(area!=last){last=area;stable.Restart();}
        if(!stable.IsRunning)stable.Start();
        return stable.ElapsedMilliseconds>215;
    }
    void Tick(){
        if(stopped)return;
        long now=wall.ElapsedMilliseconds;
        bool ready=Track();
        if(stopped)return;
        // Let the splash own the first frames. Then start the official app behind it.
        if(lead&&!Requested&&(leaving||now>=450))BeginClient();
        if(stopped)return;
        if(now>17400||(!opened&&now>4000)){Failure();return;}
        if(leaving){
            double t=Math.Max(0,1.0-(now-skippingAt)/95.0);
            movie.Volume=baseVolume*t*t;
            if(now-skippingAt>=105)movie.IsMuted=true;
            if(now-skippingAt>6300){Stop(false);return;}
        }
#if VERIFY
        if(lead&&!checkedFilm&&movie.Position.TotalMilliseconds>2500){checkedFilm=true;frame.CheckPixels("film");}
        if(lead&&!checkedMark&&movie.Position.TotalMilliseconds>11240){checkedMark=true;frame.CheckPixels("mark");}
#endif
        if(opened&&movie.Position.TotalMilliseconds>=11450){ending=true;Hold();}
        if(!(ending||leaving)||!ready)return;
        if(!blend){
            blend=true;dissolve.Start();
            guard.Interval=TimeSpan.FromMilliseconds(15);
#if VERIFY
            HandoffStart=now;
#endif
        }
        double u=Math.Min(1.0,dissolve.Elapsed.TotalMilliseconds/(leaving?155.0:560.0));
        double smooth=u*u*(3.0-2.0*u);
        bool ok=frame.SetAlpha((byte)Math.Round(255*(1.0-smooth)));
#if VERIFY
        Steps++;Layered&=ok;
        if(!checkedFade&&lead&&u>.43&&u<.87){checkedFade=true;frame.CheckPixels("fade");}
#endif
        if(u>=1.0)Stop(true);
    }
    internal void Skip(bool advance){
        if(stopped)return;
        if(!advance){Stop(false);return;}
        if(leaving)return;
        leaving=true;skippingAt=wall.ElapsedMilliseconds;baseVolume=movie.Volume;
        guard.Interval=TimeSpan.FromMilliseconds(15);
    }
    internal void Stop(bool advance){
        if(stopped)return;stopped=true;
        guard.Stop();
        try{
            frame.Dispose();
            if(advance&&!preview)clips.Advance(index);
        }finally{
            if(owner!=null){owner.ReleaseMutex();owner.Dispose();owner=null;}
            done();
        }
    }
}
