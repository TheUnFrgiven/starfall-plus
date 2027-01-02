using System;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using UnityEngine;

// Desktop builds cannot receive starfallplus:// links, so Google sign-in returns to a one-time
// listener on this computer (the loopback redirect for native apps). It accepts one /auth
// request on 127.0.0.1 only and then closes. The code it receives is useless without the PKCE
// verifier the game keeps in memory. Phones keep the native callback.
public sealed partial class StarfallPlusGame
{
    // Supabase's redirect allow list names these exact addresses.
    private static readonly int[] LoopbackPorts = { 47615, 47616, 47617 };
    private const float LoopbackMinutes = 5;
    private readonly object loopbackLock = new object();
    private TcpListener loopbackListener;
    private string loopbackCode, loopbackError;
    private float loopbackDeadline;

#if UNITY_ANDROID || UNITY_IOS || UNITY_WEBGL
    private static bool UsesLoopbackSignIn => false;
#else
    private static bool UsesLoopbackSignIn => true;
#endif

    // Returns the redirect address, or null when no listed port is free.
    private string StartLoopbackRedirect()
    {
        StopLoopbackRedirect();
        foreach (int port in LoopbackPorts)
        {
            var listener = new TcpListener(IPAddress.Loopback, port);
            try { listener.Start(); }
            catch (SocketException) { continue; }
            lock (loopbackLock) { loopbackListener = listener; loopbackCode = loopbackError = null; }
            loopbackDeadline = Time.unscaledTime + LoopbackMinutes * 60;
            new Thread(() => WaitForLoopback(listener)) { IsBackground = true, Name = "Starfall+ sign-in" }.Start();
            return "http://127.0.0.1:" + port + "/auth";
        }
        return null;
    }

    private void StopLoopbackRedirect()
    {
        TcpListener listener;
        lock (loopbackLock) { listener = loopbackListener; loopbackListener = null; }
        try { listener?.Stop(); } catch (SocketException) { }
    }

    // Runs on the listener thread; hands the result to the main thread through the locked fields.
    private void WaitForLoopback(TcpListener listener)
    {
        try
        {
            for (;;)
            {
                using (TcpClient client = listener.AcceptTcpClient())
                {
                    client.ReceiveTimeout = client.SendTimeout = 5000;
                    NetworkStream stream = client.GetStream();
                    string[] request = (ReadLine(stream) ?? "").Split(' ');
                    // Read the headers too: closing with unread request bytes resets the browser's connection.
                    for (int i = 0; i < 100; i++) { string header = ReadLine(stream); if (string.IsNullOrEmpty(header)) break; }
                    if (request.Length < 2 || request[0] != "GET" || !request[1].StartsWith("/auth?", StringComparison.Ordinal) && request[1] != "/auth")
                    {
                        // A browser may also ask for /favicon.ico; keep waiting for the real callback.
                        WriteResponse(stream, "404 Not Found", "");
                        client.Client.Shutdown(SocketShutdown.Send);
                        continue;
                    }
                    string query = request[1].Length > 5 ? request[1].Substring(6) : "";
                    string code = QueryValue(query, "code");
                    string error = code == null ? QueryValue(query, "error_description") ?? QueryValue(query, "error") ?? "missing code" : null;
                    WriteResponse(stream, "200 OK", LoopbackPage(code != null));
                    client.Client.Shutdown(SocketShutdown.Send);
                    lock (loopbackLock)
                    {
                        if (loopbackListener != listener) return;
                        loopbackCode = code; loopbackError = error;
                    }
                    return;
                }
            }
        }
        catch (SocketException) { /* Stopped: cancelled, timed out or the game closed. */ }
        catch (ObjectDisposedException) { }
        catch (InvalidOperationException) { }
        finally { try { listener.Stop(); } catch (SocketException) { } }
    }

    private static string ReadLine(NetworkStream stream)
    {
        var line = new StringBuilder();
        var buffer = new byte[1];
        while (line.Length < 4096 && stream.Read(buffer, 0, 1) == 1)
        {
            if (buffer[0] == '\n') return line.ToString().TrimEnd('\r');
            line.Append((char)buffer[0]);
        }
        return null;
    }

    private static string QueryValue(string query, string name)
    {
        foreach (string part in query.Split('&'))
        {
            int split = part.IndexOf('=');
            if (split > 0 && part.Substring(0, split) == name)
            {
                string value = Uri.UnescapeDataString(part.Substring(split + 1).Replace('+', ' '));
                return value.Length > 0 && value.Length <= 2048 ? value : null;
            }
        }
        return null;
    }

    private static void WriteResponse(NetworkStream stream, string status, string html)
    {
        byte[] body = Encoding.UTF8.GetBytes(html);
        byte[] head = Encoding.ASCII.GetBytes("HTTP/1.1 " + status + "\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: " + body.Length +
            "\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\n\r\n");
        stream.Write(head, 0, head.Length);
        stream.Write(body, 0, body.Length);
        stream.Flush();
    }

    private static string LoopbackPage(bool signedIn)
    {
        string title = signedIn ? "Signed in · Giriş tamam" : "Sign-in not finished · Giriş tamamlanmadı";
        string text = signedIn
            ? "You can close this tab and return to Starfall+.<br>Bu sekmeyi kapatıp Starfall+ oyununa dönebilirsiniz."
            : "Return to Starfall+ and try again.<br>Starfall+ oyununa dönüp yeniden deneyin.";
        return "<!doctype html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Starfall+</title>" +
            "<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0a1122;color:#e6ecf8;font:18px/1.6 system-ui,sans-serif}" +
            "main{max-width:520px;padding:32px;text-align:center}h1{font-size:28px;margin:0 0 12px}h1 span{color:#ffc760}</style></head>" +
            "<body><main><h1>Starfall<span>+</span></h1><p><strong>" + title + "</strong></p><p>" + text + "</p></main></body></html>";
    }

    // Called every frame from UpdateCloudAccount.
    private void PollLoopbackRedirect()
    {
        string code, error; bool waiting;
        lock (loopbackLock) { code = loopbackCode; error = loopbackError; waiting = loopbackListener != null; loopbackCode = loopbackError = null; }
        if (code != null) { StopLoopbackRedirect(); ExchangeGoogleCode(code); }
        else if (error != null) { StopLoopbackRedirect(); oauthVerifier = ""; accountNote = "Google sign-in was not finished. Try again."; }
        else if (waiting && Time.unscaledTime > loopbackDeadline) { StopLoopbackRedirect(); oauthVerifier = ""; accountNote = "Google sign-in timed out. Try again."; }
    }
}
