using System;
using System.IO;

namespace Linkbus.DesktopHost;

public static class AppPaths
{
    public static string PageRoot => Path.Combine(AppContext.BaseDirectory, "ui");
}
