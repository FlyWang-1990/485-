using System;
using System.IO;
using System.Reflection;
using System.Windows;
using Linkbus.DesktopHost.Bridge;
using Linkbus.DesktopHost.Parameters;
using Linkbus.DesktopHost.Serial;
using Linkbus.ProtocolCore.Serial;
using Microsoft.Web.WebView2.Core;

namespace Linkbus.DesktopHost;

public partial class MainWindow : Window
{
    private readonly SerialHost _serial = new();
    private readonly SerialTransactionCoordinator _transactions;
    private readonly ParameterTransactionService _parameters;

    public MainWindow()
    {
        _transactions = new SerialTransactionCoordinator(_serial.ConnectionToken());
        _serial.ConnectionChanged += _transactions.UpdateConnection;
        _parameters = new ParameterTransactionService(_serial, _transactions);
        InitializeComponent();
        Loaded += OnLoaded;
        Closed += OnClosed;
    }

    private async void OnLoaded(object sender, RoutedEventArgs e)
    {
        try
        {
            var userData = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "Linkbus485",
                "WebView2");
            Directory.CreateDirectory(userData);

            var environment = await CoreWebView2Environment.CreateAsync(null, userData);
            await Web.EnsureCoreWebView2Async(environment);

            var core = Web.CoreWebView2;
            core.Settings.IsStatusBarEnabled = false;
            core.NavigationStarting += (_, args) =>
            {
                if (!Uri.TryCreate(args.Uri, UriKind.Absolute, out var uri) ||
                    uri.Scheme != "https" || uri.Host != "app.local" || !uri.IsDefaultPort)
                    args.Cancel = true;
            };
            core.NewWindowRequested += (_, args) => args.Handled = true;
            core.SetVirtualHostNameToFolderMapping(
                "app.local",
                AppPaths.PageRoot,
                CoreWebView2HostResourceAccessKind.DenyCors);

            await core.AddScriptToExecuteOnDocumentCreatedAsync(LoadShim());
            new PageBridge(core, _serial, _parameters, _transactions, Dispatcher).Attach();

            core.Navigate("https://app.local/index.html");
        }
        catch (Exception ex)
        {
            WriteStartupFailure(ex);
            MessageBox.Show(
                "WebView2 初始化失败：" + ex.Message,
                "LINKBUS 485 上位机",
                MessageBoxButton.OK,
                MessageBoxImage.Error);
            Close();
        }
    }

    private static void WriteStartupFailure(Exception ex)
    {
        try
        {
            var directory = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "Linkbus485");
            Directory.CreateDirectory(directory);
            File.AppendAllText(
                Path.Combine(directory, "startup-errors.log"),
                $"[{DateTimeOffset.Now:O}] {ex}\r\n");
        }
        catch
        {
            // 诊断日志不可写时，不覆盖原始启动错误。
        }
    }

    private static string LoadShim()
    {
        var assembly = Assembly.GetExecutingAssembly();
        var name = Array.Find(assembly.GetManifestResourceNames(),
            n => n.EndsWith("fetch-shim.js", StringComparison.OrdinalIgnoreCase));
        if (name is null)
        {
            throw new InvalidOperationException("未找到内嵌的 fetch-shim.js");
        }
        using var stream = assembly.GetManifestResourceStream(name)!;
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    }

    private void OnClosed(object? sender, EventArgs e)
    {
        _parameters.Dispose();
        _serial.ConnectionChanged -= _transactions.UpdateConnection;
        _serial.Dispose();
        Web.Dispose();
    }
}
