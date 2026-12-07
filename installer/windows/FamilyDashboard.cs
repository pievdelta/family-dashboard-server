// Family Dashboard Server for Windows: the program the Start menu and the
// sign-in startup task run. It never shows a window of its own.
//
//   FamilyDashboard.exe            (Start menu) starts the server if it isn't
//                                  running, then opens the setup page
//   FamilyDashboardBackground.exe  (at sign-in) the same program under another
//                                  name: starts the server and opens nothing
//
// The server is Node running launcher.js, which keeps server.js running and
// restarts it when asked. Settings live in the package's own folder
// (%LOCALAPPDATA%\Packages\<package>\LocalState\Settings), so the Microsoft
// Store can update the program without touching them.
//
// Written for the C# 5 compiler that ships with Windows (.NET Framework 4),
// so the build needs no extra tools and the PC needs no extra runtime.
using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

[assembly: System.Reflection.AssemblyTitle("Family Dashboard Server")]
[assembly: System.Reflection.AssemblyProduct("Family Dashboard")]

static class FamilyDashboard
{
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    static extern int GetCurrentPackageFamilyName(ref uint length, StringBuilder name);

    static string baseDir = AppDomain.CurrentDomain.BaseDirectory;

    static string PackageFamilyName()
    {
        try
        {
            uint len = 0;
            GetCurrentPackageFamilyName(ref len, null);
            if (len == 0) return null;
            var sb = new StringBuilder((int)len);
            return GetCurrentPackageFamilyName(ref len, sb) == 0 ? sb.ToString() : null;
        }
        catch { return null; } // older Windows, or not packaged
    }

    static string DataDir()
    {
        string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        string pfn = PackageFamilyName();
        // run from an unpacked folder (testing): a plain folder in AppData
        if (pfn == null) return Path.Combine(local, "Family Dashboard", "Settings");
        return Path.Combine(local, "Packages", pfn, "LocalState", "Settings");
    }

    static int ReadPort(string config)
    {
        try
        {
            foreach (string line in File.ReadAllLines(config))
            {
                Match m = Regex.Match(line, @"^\s*PORT\s*=\s*(\d+)");
                if (m.Success) return int.Parse(m.Groups[1].Value);
            }
        }
        catch { }
        return 3000;
    }

    static bool Running(int port)
    {
        try
        {
            var req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + "/setup");
            req.Timeout = 1500;
            req.Proxy = null;
            req.AllowAutoRedirect = false;
            using (req.GetResponse()) { }
            return true;
        }
        catch (WebException e)
        {
            return e.Response != null; // it answered, even if with an error page
        }
        catch { return false; }
    }

    static void Log(string dataDir, string msg)
    {
        try
        {
            string dir = Path.Combine(dataDir, "logs");
            Directory.CreateDirectory(dir);
            File.AppendAllText(Path.Combine(dir, "windows-launcher.log"),
                DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " " + msg + Environment.NewLine);
        }
        catch { }
    }

    static void StartServer(string dataDir)
    {
        string node = Path.Combine(baseDir, "node", "node.exe");
        string launcher = Path.Combine(baseDir, "app", "launcher.js");
        var psi = new ProcessStartInfo(node, "\"" + launcher + "\"");
        psi.UseShellExecute = false;
        psi.CreateNoWindow = true;
        psi.WindowStyle = ProcessWindowStyle.Hidden;
        psi.WorkingDirectory = dataDir;
        psi.EnvironmentVariables["FD_DATA"] = dataDir;
        psi.EnvironmentVariables["FD_PACKAGED"] = "1";
        psi.EnvironmentVariables["FD_UPDATES"] = "store";
        psi.EnvironmentVariables["PATH"] = Path.Combine(baseDir, "node") + ";" + Environment.GetEnvironmentVariable("PATH");
        Process.Start(psi);
        Log(dataDir, "Started the server.");
    }

    [STAThread]
    static int Main(string[] args)
    {
        string exe = Path.GetFileNameWithoutExtension(Process.GetCurrentProcess().MainModule.FileName);
        bool background = exe.IndexOf("Background", StringComparison.OrdinalIgnoreCase) >= 0
            || Array.IndexOf(args, "--background") >= 0;

        string dataDir = DataDir();
        Directory.CreateDirectory(Path.Combine(dataDir, "logs"));

        // a starting config.txt (the setup page and the app fill in the rest)
        string config = Path.Combine(dataDir, "config.txt");
        if (!File.Exists(config))
        {
            string example = Path.Combine(baseDir, "app", "config.example.txt");
            if (File.Exists(example)) File.Copy(example, config);
        }
        int port = ReadPort(config);

        // one launcher at a time, so two quick clicks don't start two servers
        bool mine;
        using (var gate = new Mutex(true, "Local\\FamilyDashboardServerLauncher", out mine))
        {
            if (!mine)
            {
                try { if (!gate.WaitOne(60000)) return 1; }
                catch (AbandonedMutexException) { } // the other one quit early; ours now
            }
            try
            {
                if (!Running(port))
                {
                    try { StartServer(dataDir); }
                    catch (Exception e) { Log(dataDir, "Couldn't start the server: " + e.Message); return 1; }
                    for (int i = 0; i < 60 && !Running(port); i++) Thread.Sleep(1000);
                }
            }
            finally { gate.ReleaseMutex(); }
        }

        if (!background)
        {
            try { Process.Start(new ProcessStartInfo("http://localhost:" + port + "/setup") { UseShellExecute = true }); }
            catch (Exception e) { Log(dataDir, "Couldn't open the browser: " + e.Message); }
        }
        return 0;
    }
}
