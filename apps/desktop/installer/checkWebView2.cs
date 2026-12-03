using System;
using Microsoft.Win32;

internal static class CheckWebView2
{
    private const string ClientKey = @"Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
    private static readonly Version MinimumVersion = new Version(120, 0, 0, 0);

    private static Version ReadVersion(RegistryKey root)
    {
        using (RegistryKey key = root.OpenSubKey(ClientKey, false))
        {
            string value = key == null ? null : key.GetValue("pv") as string;
            Version version;
            return Version.TryParse(value, out version) && version > new Version(0, 0, 0, 0) ? version : null;
        }
    }

    private static Version FindRuntime()
    {
        Version machine = null;
        try
        {
            using (RegistryKey root = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry32))
                machine = ReadVersion(root);
        }
        catch (Exception error) { Console.WriteLine("HKLM WebView2 registry check: " + error.GetType().Name); }

        Version currentUser = null;
        try
        {
            using (RegistryKey root = RegistryKey.OpenBaseKey(RegistryHive.CurrentUser, RegistryView.Default))
                currentUser = ReadVersion(root);
        }
        catch (Exception error) { Console.WriteLine("HKCU WebView2 registry check: " + error.GetType().Name); }

        if (machine == null) return currentUser;
        return currentUser == null || machine >= currentUser ? machine : currentUser;
    }

    private static int Main()
    {
        Version version = FindRuntime();
        if (version == null)
        {
            Console.WriteLine("WebView2 Runtime is not registered.");
            return 1;
        }
        Console.WriteLine("WebView2 Runtime version: " + version);
        if (version < MinimumVersion)
        {
            Console.WriteLine("Installed WebView2 Runtime is older than " + MinimumVersion + ".");
            return 3;
        }
        return 0;
    }
}
