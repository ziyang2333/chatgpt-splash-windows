using System;
using System.IO;
using System.Runtime.InteropServices;
// Only this user's Startup shortcut, with an exact target and argument check.
internal static class Startup {
    internal static readonly string Link=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Startup),"Orbit Dawn - ChatGPT.lnk");
    internal static readonly string Exe=System.Reflection.Assembly.GetExecutingAssembly().Location;
    static bool WithShortcut(bool write){
        dynamic shell=null,link=null;
        try {
            shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell",true));
            link=shell.CreateShortcut(Link);
            if(write){
                link.TargetPath=Exe;
                link.WorkingDirectory=Path.GetDirectoryName(Exe);
                link.Arguments="--login";
                link.IconLocation=Exe+",0";
                link.Description="仅当 ChatGPT 新开主窗口时播放轨道晨曦。右键托盘图标可以暂停、退出或取消登录启动。";
                link.Save();
            }
            return String.Equals((string)link.TargetPath,Exe,StringComparison.OrdinalIgnoreCase)&&
                   String.Equals((string)link.Arguments,"--login",StringComparison.Ordinal);
        }finally{
            if(link!=null)Marshal.FinalReleaseComObject(link);
            if(shell!=null)Marshal.FinalReleaseComObject(shell);
        }
    }
    public static bool Enabled(){return File.Exists(Link)&&WithShortcut(false);}
    public static void Desktop(){
        var path=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),"ChatGPT · 轨道晨曦.lnk");
        if(File.Exists(path))throw new IOException("桌面已有同名快捷方式，已保留原文件。");
        dynamic shell=null,shortcut=null;
        try{
            shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell",true));
            shortcut=shell.CreateShortcut(path);
            shortcut.TargetPath=Exe;
            shortcut.WorkingDirectory=Path.GetDirectoryName(Exe);
            shortcut.Arguments="--open";
            shortcut.IconLocation=Exe+",0";
            shortcut.Save();
        }finally{
            if(shortcut!=null)Marshal.FinalReleaseComObject(shortcut);
            if(shell!=null)Marshal.FinalReleaseComObject(shell);
        }
    }
    public static void Set(bool on){
        if(File.Exists(Link)){
            if(!Enabled())throw new IOException("已有同名快捷方式，已保留原文件。");
            if(!on)File.Delete(Link);
        }else if(on){
            if(!WithShortcut(true)||!Enabled())throw new IOException("无法验证登录启动快捷方式。");
        }
    }
}
