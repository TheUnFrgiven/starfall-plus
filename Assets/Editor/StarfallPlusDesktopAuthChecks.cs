#if UNITY_EDITOR
using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Threading;
using UnityEditor;
using UnityEngine;

// Drives the desktop Google sign-in listener with real HTTP requests on this computer.
internal static class StarfallPlusDesktopAuthChecks
{
    private static void Require(bool value, string reason) { if (!value) throw new Exception(reason); }

    private static (int status, string body) Get(string url)
    {
        var request = (HttpWebRequest)WebRequest.Create(url);
        request.Timeout = 5000; request.Proxy = null;
        try
        {
            using (var response = (HttpWebResponse)request.GetResponse())
            using (var reader = new StreamReader(response.GetResponseStream())) return ((int)response.StatusCode, reader.ReadToEnd());
        }
        catch (WebException e) when (e.Response is HttpWebResponse failed) { using (failed) return ((int)failed.StatusCode, ""); }
    }

    private static object WaitFor(StarfallPlusEconomyChecks.Probe p, string field)
    {
        for (int i = 0; i < 100; i++) { object value = p.Get(field); if (value != null) return value; Thread.Sleep(20); }
        return null;
    }

    public static void Run()
    {
        TcpListener taken = null;
        try
        {
            using (var p = new StarfallPlusEconomyChecks.Probe())
            {
                string redirect = (string)p.Call("StartLoopbackRedirect");
                Require(redirect == "http://127.0.0.1:47615/auth", "Unexpected redirect address: " + redirect);
                Require(Get("http://127.0.0.1:47615/favicon.ico").status == 404, "Other paths must be refused.");
                Require(p.Get("loopbackCode") == null, "A stray request must not finish sign-in.");
                var reply = Get(redirect + "?code=ab%2Bc-123&state=x");
                Require(reply.status == 200 && reply.body.Contains("Signed in"), "The browser did not get the signed-in page.");
                Require((string)WaitFor(p, "loopbackCode") == "ab+c-123", "The code was not handed to the game.");
                p.Set("oauthVerifier", ""); // No real exchange in the check.
                p.Call("PollLoopbackRedirect");
                Require(p.Get("loopbackListener") == null && p.Get("loopbackCode") == null, "The listener must close after one callback.");
                bool closed;
                try { Get(redirect + "?code=again"); closed = false; } catch (WebException) { closed = true; }
                Require(closed, "A second callback reached a closed listener.");

                p.Call("StartLoopbackRedirect");
                reply = Get(redirect + "?error=access_denied&error_description=User+cancelled");
                Require(reply.status == 200 && reply.body.Contains("not finished"), "A cancelled sign-in must say so in the browser.");
                Require((string)WaitFor(p, "loopbackError") == "User cancelled", "The cancellation was not handed to the game.");
                p.Call("PollLoopbackRedirect");
                Require(((string)p.Get("accountNote")).Contains("not finished") && p.Get("loopbackListener") == null, "The game must report a cancelled sign-in.");

                taken = new TcpListener(IPAddress.Loopback, 47615); taken.Start();
                Require((string)p.Call("StartLoopbackRedirect") == "http://127.0.0.1:47616/auth", "A busy port must fall back to the next listed one.");
                p.Set("loopbackDeadline", -1f);
                p.Call("PollLoopbackRedirect");
                Require(((string)p.Get("accountNote")).Contains("timed out") && p.Get("loopbackListener") == null, "An abandoned sign-in must time out.");
            }
            Debug.Log("STARFALL+ DESKTOP SIGN-IN CHECKS PASSED: loopback callback, refused paths, one use, cancellation, busy port and timeout.");
            EditorApplication.Exit(0);
        }
        catch (Exception e) { Debug.LogException(e); EditorApplication.Exit(1); }
        finally { taken?.Stop(); }
    }
}
#endif
