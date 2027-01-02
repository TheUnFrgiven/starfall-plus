using System;
using System.Collections;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using UnityEngine;

// "Remember me on this device": keeps the sign-in and the waiting questions on the device, so the game
// opens straight into the learner's account without internet. Answers wait in the outbox and upload
// when a connection returns. It is off unless the player ticks it, because anyone who opens the game on
// a remembering device plays as that learner. The password is never stored.
public sealed partial class StarfallPlusGame
{
    private const string RememberedKey = "starfall.session";
    private bool rememberAccount, confirmRestoredSession;

    // Only where the saved sign-in is protected: encrypted on Windows, private to the app on phones.
    // Mac and Linux keep PlayerPrefs in a plain file, so the choice is not offered there.
    private static bool CanRememberAccount => Application.platform != RuntimePlatform.WebGLPlayer && (Application.isMobilePlatform ||
        Application.platform == RuntimePlatform.WindowsPlayer || Application.platform == RuntimePlatform.WindowsEditor);

    // True while an account is open, with or without a connection. SignedIn means the server can be used now.
    private bool HoldsAccount => SignedIn || accountRefresh.Length > 0;
    private string SavedQueuePath => Path.Combine(Application.persistentDataPath, "starfall-queue-v1-" + accountLearner + ".json");

    private void SaveRememberedSession()
    {
        if (!CanPersistProgress || !CanRememberAccount || !rememberAccount || accountLearner.Length == 0 || accountRefresh.Length == 0) return;
        var saved = new StarfallRememberedSession { server = online.url, learner = accountLearner, username = accountUsername,
            refresh = accountRefresh, student = studentAccount, chosen = !studentAccount };
        try
        {
            PlayerPrefs.SetString(RememberedKey, Protect(JsonUtility.ToJson(saved)));
            PlayerPrefs.Save();
        }
        catch (Exception e) { Debug.LogWarning("Sign-in could not be remembered: " + e.GetType().Name); }
    }

    private void ForgetRememberedSession()
    {
        if (!CanPersistProgress) return;
        PlayerPrefs.DeleteKey(RememberedKey);
        PlayerPrefs.Save();
        try { if (accountLearner.Length > 0) File.Delete(SavedQueuePath); }
        catch (Exception e) { Debug.LogWarning("Saved questions could not be removed: " + e.GetType().Name); }
    }

    private void SetRememberAccount(bool remember)
    {
        rememberAccount = remember && CanRememberAccount;
        if (!HoldsAccount) return;
        if (remember) { SaveRememberedSession(); SaveAssignedQueue(); }
        else ForgetRememberedSession();
    }

    // Opens the remembered account at startup. The server confirms it as soon as there is a connection.
    private void RestoreRememberedSession()
    {
        if (!CanPersistProgress || !CanRememberAccount || !OnlineConfigured || !PlayerPrefs.HasKey(RememberedKey)) return;
        StarfallRememberedSession saved = null;
        try { saved = JsonUtility.FromJson<StarfallRememberedSession>(Unprotect(PlayerPrefs.GetString(RememberedKey))); }
        catch (Exception e) { Debug.LogWarning("Remembered sign-in could not be read: " + e.GetType().Name); }
        if (saved == null || !saved.IsFor(online.url)) { ForgetRememberedSession(); return; }
        rememberAccount = confirmRestoredSession = true;
        accountLearner = saved.learner; accountUsername = saved.username; studentAccount = saved.student; accountRefresh = saved.refresh;
        learningProfile = new StarfallLearningProfile(); LoadLearningProfile(); learningProfile.Validate(); reducedMotion = learningProfile.ReducedMotion;
        learningProfile.WelcomeComplete = true;
        ApplyLivery(); LoadAttemptOutbox(); LoadAssignedQueue();
        accountNote = "";
    }

    private IEnumerator RefreshGameSession()
    {
        refreshingSession = true;
        string refresh = accountRefresh;
        yield return OnlineRequest("/auth/v1/token?grant_type=refresh_token", Body("refresh_token", refresh), text =>
        {
            if (refresh != accountRefresh || signingOut) return;
            UpdateSessionTokens(JsonUtility.FromJson<StarfallSession>(text));
            SaveRememberedSession();
        }, authenticated: false, failed: status =>
        {
            retryRefreshAt = Time.unscaledTime + 15;
            // No connection keeps the account open on the device. Only a refusal from the server ends it.
            if (refresh != accountRefresh || signingOut || !StarfallRememberedSession.Ended(status)) return;
            ClearAccountSession();
            accountNote = "Please sign in again to continue online.";
        });
        refreshingSession = false;
        if (confirmRestoredSession && SignedIn) yield return ConfirmRestoredSession();
    }

    // The account may have changed while the device was offline: a new nickname, or a removed learner.
    private IEnumerator ConfirmRestoredSession()
    {
        confirmRestoredSession = false;
        CheckGameSupport();
        string learner = accountLearner;
        yield return OnlineRequest("/rest/v1/rpc/account_state", "{}", text =>
        {
            if (learner != accountLearner) return;
            var state = JsonUtility.FromJson<StarfallAccountState>(text);
            StarfallLearner found = state?.student == studentAccount ? state.Resolve(learner) : null;
            if (found == null)
            {
                ClearAccountSession();
                accountNote = "This profile is no longer available. Please sign in again.";
                return;
            }
            accountUsername = state.username; studentAccount = state.student; if (!studentAccount || !learningProfile.LocalNickname) learningProfile.CadetName = found.nickname;
            SaveLearningProfile(); SaveRememberedSession();
        }, failed: _ => confirmRestoredSession = true);
    }

    private void SaveAssignedQueue()
    {
        if (!CanPersistProgress || !rememberAccount || accountLearner.Length == 0) return;
        try
        {
            Directory.CreateDirectory(Application.persistentDataPath);
            string path = SavedQueuePath;
            File.WriteAllText(path + ".tmp", JsonUtility.ToJson(queueState.Save()));
            if (File.Exists(path)) File.Replace(path + ".tmp", path, null);
            else File.Move(path + ".tmp", path);
        }
        catch (Exception e) { Debug.LogWarning("Questions could not be saved for offline play: " + e.GetType().Name); }
    }

    private void LoadAssignedQueue()
    {
        if (!CanPersistProgress || !File.Exists(SavedQueuePath)) return;
        try { queueState.Restore(JsonUtility.FromJson<StarfallSavedQueue>(File.ReadAllText(SavedQueuePath))); }
        catch (Exception e) { Debug.LogWarning("Saved questions could not be read: " + e.GetType().Name); }
    }

    private bool AccountCheck(string label, bool value, Rect row)
    {
        UiRound(new Rect(row.x, row.y + 3, 28, 28), UiBlue, 3);
        UiRound(new Rect(row.x + 2, row.y + 5, 24, 24), value ? UiBlue : Color.white, 2);
        if (value) UiText("✓", new Rect(row.x, row.y, 28, 32), 23, true, Color.white, TextAnchor.MiddleCenter);
        UiText(label, new Rect(row.x + 42, row.y, row.width - 42, row.height), 21);
        return GUI.Button(row, GUIContent.none, GUIStyle.none) ? !value : value;
    }

    private void DrawRememberAccount(Rect row)
    {
        if (!CanRememberAccount) return;
        bool remember = AccountCheck("Remember me on this device. Leave this off if others use it too.", rememberAccount, row);
        if (remember != rememberAccount) SetRememberAccount(remember);
    }

    // Windows keeps PlayerPrefs in the registry, so the sign-in is encrypted for this Windows user there.
    // On phones PlayerPrefs is private to the app.
#if UNITY_STANDALONE_WIN || UNITY_EDITOR_WIN
    [StructLayout(LayoutKind.Sequential)] private struct DataBlob { public int Size; public IntPtr Data; }
    [DllImport("crypt32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool CryptProtectData(ref DataBlob input, string description, IntPtr entropy, IntPtr reserved, IntPtr prompt, int flags, out DataBlob output);
    [DllImport("crypt32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool CryptUnprotectData(ref DataBlob input, IntPtr description, IntPtr entropy, IntPtr reserved, IntPtr prompt, int flags, out DataBlob output);
    [DllImport("kernel32.dll")] private static extern IntPtr LocalFree(IntPtr memory);

    private static string Protect(string text) => Convert.ToBase64String(WindowsCrypt(Encoding.UTF8.GetBytes(text), true));
    private static string Unprotect(string text) => Encoding.UTF8.GetString(WindowsCrypt(Convert.FromBase64String(text), false));

    private static byte[] WindowsCrypt(byte[] bytes, bool protect)
    {
        const int noPrompt = 1;
        var input = new DataBlob { Size = bytes.Length, Data = Marshal.AllocHGlobal(bytes.Length) };
        try
        {
            Marshal.Copy(bytes, 0, input.Data, bytes.Length);
            bool done = protect ? CryptProtectData(ref input, null, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, noPrompt, out DataBlob output)
                : CryptUnprotectData(ref input, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, noPrompt, out output);
            if (!done) throw new InvalidOperationException("Windows could not process the saved sign-in.");
            try { var result = new byte[output.Size]; Marshal.Copy(output.Data, result, 0, output.Size); return result; }
            finally { LocalFree(output.Data); }
        }
        finally { Marshal.FreeHGlobal(input.Data); }
    }
#else
    private static string Protect(string text) => text;
    private static string Unprotect(string text) => text;
#endif
}
