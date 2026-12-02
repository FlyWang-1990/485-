using System;
using System.Collections.Generic;
using System.Linq;
using System.Windows.Forms;
using System.IO;

namespace SineIAP
{
    static class Program
    {
        //<summary>
        //application entrance
        //</summary>
        [STAThread]
        static void Main()
        {
            // 捕获后台线程（你的串口线程）的未处理异常
            AppDomain.CurrentDomain.UnhandledException += (sender, e) =>
            {
                LogCrash(e.ExceptionObject as Exception, "后台线程致命错误");
            };

            // 捕获UI线程的未处理异常
            Application.ThreadException += (sender, e) =>
            {
                LogCrash(e.Exception, "UI线程异常");
            };

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new MainForm());
        }

        static void LogCrash(Exception ex, string source)
        {
            try
            {
                string logPath = Path.Combine(Application.StartupPath, "crash_log.txt");
                string message = $"[{DateTime.Now}] [{source}]\n{ex?.ToString() ?? "未知异常"}\n\n";
                File.AppendAllText(logPath, message);
            }
            catch { /* 日志记录失败也不应再次引发异常 */ }
        }
    }
}
