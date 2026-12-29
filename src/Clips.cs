using System;
using System.IO;
using System.Windows;
using System.Windows.Media;
using System.Windows.Input;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Threading;
using System.Threading;
using System.Diagnostics;

internal sealed class Clips {
    internal static readonly string Root=AppDomain.CurrentDomain.BaseDirectory;
    internal readonly string Slot;
    readonly string media;
    // Personal files always take precedence over the anonymous fallback.
    static readonly string[] Names={"intro","intro-2","intro-3","default"};
    public Clips(string root){
        Slot=Path.Combine(root,"next.txt");media=Path.Combine(root,"media");
    }
    public string Clip(int i){return Path.Combine(media,Names[i]+".mp4");}
    public int Choose(){
        int index=0;
        try{
            int value;
            using(var f=new StreamReader(Slot))
                if(int.TryParse(f.ReadLine(),out value)&&value>=0&&value<3)index=value;
        }catch(IOException){}catch(UnauthorizedAccessException){}
        for(int i=0;i<3;i++)if(File.Exists(Clip((i+index)%3)))return (i+index)%3;
        return File.Exists(Clip(3))?3:-1;
    }
    public void Advance(int index){
        if(index==3)return;
        try{
            if(File.Exists(Slot)&&(File.GetAttributes(Slot)&FileAttributes.ReparsePoint)!=0)return;
            File.WriteAllText(Slot,((index+1)%3).ToString());
        }catch(IOException){}catch(UnauthorizedAccessException){}
    }
}
