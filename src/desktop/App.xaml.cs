using System;
using System.IO;
using System.IO.Ports;
using System.Windows;
using Microsoft.Web.WebView2.Core;

namespace Linkbus.DesktopHost;

public partial class App : Application
{
    protected override void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);
        if (e.Args.Length == 1 && e.Args[0] == "--self-test")
        {
            Shutdown(CheckRuntime());
            return;
        }

        new MainWindow().Show();
    }

    private static int CheckRuntime()
    {
        try
        {
            foreach (var file in new[] { "index.html", "workbench.css", "workbench.mjs", "protocol.mjs" })
            {
                if (!File.Exists(Path.Combine(AppPaths.PageRoot, file))) return 2;
            }
            if (string.IsNullOrEmpty(CoreWebView2Environment.GetAvailableBrowserVersionString())) return 3;
            _ = SerialPort.GetPortNames();
            return 0;
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine(ex.Message);
            return 4;
        }
    }
}
