using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using UnityEngine;
using UnityEngine.Networking;

public sealed partial class StarfallPlusGame
{
    private StarfallOnlineConfig online = new StarfallOnlineConfig();
    private string accountUsername = "", accountEmail = "", accountPassword = "", accountCurrentPassword = "", accountNote = "", accountToken = "", accountLearner = "", oauthVerifier = "";
    private bool adultLogin, editingAccount, openingProfile, accountBusy, parentAccepted, nicknamePrompt, googleAvailable, studentAccount;
    private bool refreshingSession, signingOut, returnToClassActivities, focusSignIn;
    private string accountRefresh = "";
    private float accountExpires, retryRefreshAt;
    private bool OnlineConfigured => online != null && Uri.TryCreate(online.url, UriKind.Absolute, out Uri u) && u.Scheme == "https" && !string.IsNullOrWhiteSpace(online.publishableKey);
    private bool SignedIn => !string.IsNullOrEmpty(accountToken) && Time.unscaledTime < accountExpires;
    private readonly Queue<StarfallAttempt> cloudAttempts = new Queue<StarfallAttempt>();
    [Serializable] private sealed class AttemptOutbox { public StarfallAttempt[] records; }
    private string AttemptOutboxPath => Path.Combine(Application.persistentDataPath, "starfall-outbox-v1-" + accountLearner + ".json");
    private bool sendingAttempt, sendingSnapshot;
    private StarfallGameSnapshot pendingSnapshot;

    private void InitializeAccount()
    {
        TextAsset config = Resources.Load<TextAsset>("StarfallOnline");
        if (config != null) { try { online = JsonUtility.FromJson<StarfallOnlineConfig>(config.text); } catch { accountNote = "Online setup is incomplete."; } }
        if (OnlineConfigured && Application.platform != RuntimePlatform.WebGLPlayer) StartCoroutine(OnlineRequest("/auth/v1/settings", null, text => { var settings = JsonUtility.FromJson<StarfallAuthSettings>(text); googleAvailable = settings.external != null && settings.external.google; }, "GET", false, _ => { }));
        Application.deepLinkActivated += ReceiveAccountLink;
        CheckGameSupport();
        RestoreRememberedSession();
        RestoreProfileMission();
    }

    private void UpdateCloudAccount()
    {
        PollLoopbackRedirect();
        if (accountToken.Length > 0 && !HoldsAccount && !refreshingSession && !signingOut)
        {
            ClearAccountSession();
            accountNote = "Please sign in again to continue online.";
        }
        if (!signingOut && !refreshingSession && accountRefresh.Length > 0 && Time.unscaledTime >= retryRefreshAt &&
            Time.unscaledTime >= accountExpires - 60) StartCoroutine(RefreshGameSession());
        if (signingOut || gameOutdated) return;
        RefreshAssignedQueue();
        if (SignedIn && pendingSnapshot != null && !sendingSnapshot) StartCoroutine(SendGameSnapshot());
        if (SignedIn && accountLearner.Length > 0 && cloudAttempts.Count > 0 && !sendingAttempt) StartCoroutine(SendAttempt());
    }

    private IEnumerator OnlineRequest(string path, string json, Action<string> success, string method = "POST", bool authenticated = true,
        Action<long> failed = null)
    {
        if (!OnlineConfigured) { accountNote = "Online accounts are not connected yet. Local play is available."; yield break; }
        if (OnlineBlocked(path)) yield break;
        using (var req = new UnityWebRequest(online.url.TrimEnd('/') + path, method))
        {
            req.downloadHandler = new DownloadHandlerBuffer(); req.timeout = 20;
            if (json != null) { req.uploadHandler = new UploadHandlerRaw(Encoding.UTF8.GetBytes(json)); req.SetRequestHeader("Content-Type", "application/json"); }
            req.SetRequestHeader("apikey", online.publishableKey);
            if (authenticated && SignedIn) req.SetRequestHeader("Authorization", "Bearer " + accountToken);
            yield return req.SendWebRequest();
            if (req.result != UnityWebRequest.Result.Success)
            {
                if (failed != null) { failed(req.responseCode); yield break; }
                accountNote = req.responseCode == 401 ? "Please sign in again or check your details." : "That could not be completed. Check your connection and details.";
                if (req.responseCode >= 400 && req.downloadHandler.text.StartsWith("{"))
                { try { var error = JsonUtility.FromJson<StarfallAccountReply>(req.downloadHandler.text); string note = error.error ?? error.message; if (!string.IsNullOrEmpty(note) && note.Length < 300) accountNote = note; } catch { } }
                yield break;
            }
            success?.Invoke(req.downloadHandler.text);
        }
    }
    private static string JsonValue(string value) => JsonUtility.ToJson(new StringValue { value = value }).Substring(9).TrimEnd('}');
    [Serializable] private sealed class StringValue { public string value; }
    private static string Body(params string[] pairs)
    { var b = new StringBuilder("{"); for (int i = 0; i < pairs.Length; i += 2) { if (i > 0) b.Append(','); b.Append(JsonValue(pairs[i])).Append(':').Append(JsonValue(pairs[i + 1])); } return b.Append('}').ToString(); }

    private void AcceptSession(StarfallSession session)
    {
        accountPassword = accountCurrentPassword = "";
        if (session == null || string.IsNullOrEmpty(session.access_token)) { accountNote = "Check the parent's email to confirm, then sign in."; return; }
        if (gameOutdated || HoldsAccount || signingOut || hubPage != HubPage.Account) return;
        ResetLeaderboard();
        cloudAttempts.Clear(); pendingSnapshot = null;
        accountEmail = session.user?.email ?? "";
        UpdateSessionTokens(session);
        string token = accountToken;
        openingProfile = true;
        accountNote = "Opening your profile…";
        void Failed()
        {
            if (token != accountToken || signingOut) return;
            ClearAccountSession();
            accountNote = "Couldn't open your profile. Check your connection and sign in again.";
        }
        StartCoroutine(OnlineRequest("/rest/v1/rpc/account_state", "{}", text =>
        {
            if (token != accountToken || signingOut) return;
            StarfallAccountState state;
            try { state = JsonUtility.FromJson<StarfallAccountState>(text); }
            catch (ArgumentException) { Failed(); return; }
            if (state?.learners == null || (state.student && state.Resolve() == null)) { Failed(); return; }
            openingProfile = false;
            accountUsername = state.username; studentAccount = state.student;
            accountNote = "";
            if (studentAccount) { accountEmail = ""; OpenLearner(state.Resolve()); }
            else if (state.learners.Length > 0) { profileChoices = state; profilePage = 0; }
            else accountNote = "Use the Learning Portal to set up a student login.";
        }, failed: _ => Failed()));
    }
    private void UpdateSessionTokens(StarfallSession session)
    {
        accountToken = session.access_token;
        accountRefresh = session.refresh_token ?? "";
        accountExpires = Time.unscaledTime + Mathf.Max(0, session.expires_in);
        retryRefreshAt = 0;
    }

    private IEnumerator Authenticate()
    {
        accountBusy = true; accountNote = "Connecting…";
        string identity = accountUsername.Trim().ToLowerInvariant();
        bool useEmail = adultLogin && identity.Contains("@");
        string json = Body("action", "login", "username", useEmail ? "" : identity,
            "email", useEmail ? identity : "", "password", accountPassword);
        oauthVerifier = ""; StopLoopbackRedirect();
        int request = loginRequest;
        yield return OnlineRequest("/functions/v1/accounts", json, text =>
        {
            if (request != loginRequest) return;
            var reply = JsonUtility.FromJson<StarfallAccountReply>(text);
            if (reply.session != null) AcceptSession(reply.session);
            else accountNote = "Check your details and try again.";
        }, authenticated:false);
        accountPassword = ""; accountBusy = false;
    }
    private void BeginGoogleSignIn()
    {
        if (Application.platform == RuntimePlatform.WebGLPlayer || !OnlineConfigured || !adultLogin || !parentAccepted || !googleAvailable) return;
        byte[] bytes = new byte[32]; using (var rng = RandomNumberGenerator.Create()) rng.GetBytes(bytes);
        oauthVerifier = Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        string challenge; using (var sha = SHA256.Create()) challenge = Convert.ToBase64String(sha.ComputeHash(Encoding.ASCII.GetBytes(oauthVerifier))).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        string redirect = online.redirect;
        if (UsesLoopbackSignIn && (redirect = StartLoopbackRedirect()) == null)
        {
            oauthVerifier = "";
            accountNote = "Google sign-in could not start on this computer. Use a username and password instead.";
            return;
        }
        Application.OpenURL(online.url.TrimEnd('/') + "/auth/v1/authorize?provider=google&redirect_to=" + Uri.EscapeDataString(redirect) + "&code_challenge=" + challenge + "&code_challenge_method=s256&scope=openid%20email%20profile");
        accountNote = "Finish the parent's Google sign-in in your browser, then come back here.";
    }
    private void ExchangeGoogleCode(string code)
    {
        if (oauthVerifier.Length == 0) return;
        string verifier = oauthVerifier; oauthVerifier = "";
        accountNote = "Connecting…";
        int request = loginRequest;
        StartCoroutine(OnlineRequest("/auth/v1/token?grant_type=pkce", Body("auth_code", code, "code_verifier", verifier),
            text => { if (request == loginRequest && adultLogin) AcceptSession(JsonUtility.FromJson<StarfallSession>(text)); }, authenticated:false));
    }
    private void ReceiveAccountLink(string link)
    {
        if (!Uri.TryCreate(link, UriKind.Absolute, out Uri actual) || !Uri.TryCreate(online.redirect, UriKind.Absolute, out Uri expected) || actual.Scheme != expected.Scheme || actual.Host != expected.Host || actual.AbsolutePath != expected.AbsolutePath || oauthVerifier.Length == 0) return;
        foreach (string part in actual.Query.TrimStart('?').Split('&'))
        {
            string[] pieces = part.Split(new[] { '=' }, 2); if (pieces.Length != 2 || pieces[0] != "code") continue;
            ExchangeGoogleCode(Uri.UnescapeDataString(pieces[1]));
        }
    }
    private void SaveNickname()
    {
        learningProfile.CadetName = learningProfile.CadetName.Trim(); learningProfile.Validate();
        if (SignedIn && !studentAccount && accountLearner.Length > 0) StartCoroutine(OnlineRequest("/rest/v1/rpc/rename_learner", Body("learner", accountLearner, "nickname", learningProfile.CadetName), _ => accountNote = "Nickname saved online."));
        learningProfile.WelcomeComplete = true; SaveLearningProfile(); nicknamePrompt = false; NavigateHub(HubPage.Home);
    }
    private void QueueCloudAttempt(StarfallAttempt record)
    {
        if (!CanPersistProgress || accountLearner.Length == 0) return;
        attemptSequence++;
        cloudAttempts.Enqueue(record);
        SaveAttemptOutbox();
    }
    private void LoadAttemptOutbox()
    {
        if (!CanPersistProgress || !File.Exists(AttemptOutboxPath)) return;
        try
        {
            var saved = JsonUtility.FromJson<AttemptOutbox>(File.ReadAllText(AttemptOutboxPath));
            foreach (var record in saved?.records ?? Array.Empty<StarfallAttempt>())
                if (record != null) cloudAttempts.Enqueue(record);
        }
        catch (Exception e) { Debug.LogWarning("Learning sync queue could not be read: " + e.GetType().Name); }
    }
    private void SaveAttemptOutbox()
    {
        if (!CanPersistProgress || accountLearner.Length == 0) return;
        try
        {
            Directory.CreateDirectory(Application.persistentDataPath);
            string path = AttemptOutboxPath;
            File.WriteAllText(path + ".tmp", JsonUtility.ToJson(new AttemptOutbox {records = cloudAttempts.ToArray()}));
            if (File.Exists(path)) File.Replace(path + ".tmp", path, null);
            else File.Move(path + ".tmp", path);
        }
        catch (Exception e) { Debug.LogWarning("Learning sync queue could not be saved: " + e.GetType().Name); }
    }
    private IEnumerator SendAttempt()
    {
        sendingAttempt = true; StarfallAttempt a = cloudAttempts.Peek(); bool delivered = false;
        bool rejected = false;
        string learner = accountLearner;
        string json = "{\"id\":" + JsonValue(a.Id) + ",\"learner\":" + JsonValue(learner) + ",\"event\":" + JsonUtility.ToJson(a) + "}";
        yield return OnlineRequest("/rest/v1/rpc/record_device_attempt", json, _ => delivered = true,
            failed: status => {
                if (learner != accountLearner) return;
                // Revoked work must not hold later answers behind it. Keep the local history.
                rejected = status == 400 || status == 403;
                if (status == 401) { accountExpires = 0; confirmRestoredSession = true; }
            });
        if ((delivered || rejected) && cloudAttempts.Count > 0 && ReferenceEquals(cloudAttempts.Peek(), a))
        {
            cloudAttempts.Dequeue();
            SaveAttemptOutbox();
            if (cloudAttempts.Count == 0) queueCheckedAt = -QueueRefreshSeconds;
        }
        if (!delivered && !rejected) yield return new WaitForSecondsRealtime(20);
        sendingAttempt = false;
    }
    private void QueueGameSnapshot()
    {
        if (studentAccount || IsLessonExpedition || !CanPersistProgress || !SignedIn || accountLearner.Length == 0) return;
        pendingSnapshot = new StarfallGameSnapshot { Night = night, Level = astronautLevel, Kills = lifetimeKills, Upgrades = InstalledRanks, Health = coreHp, Shield = ActiveShieldHp, Metal = alloy, Crystals = crystal };
    }
    private IEnumerator SendGameSnapshot()
    {
        sendingSnapshot = true; var value = pendingSnapshot; pendingSnapshot = null;
        yield return OnlineRequest("/rest/v1/rpc/save_game_snapshot", "{\"learner\":" + JsonValue(accountLearner) + ",\"snapshot\":" + JsonUtility.ToJson(value) + "}", null);
        sendingSnapshot = false;
    }
    private string AccountField(string label, string value, Rect rect, bool password = false, string control = "")
    {
        UiText(label, new Rect(rect.x, rect.y, rect.width, 29), 20, true);
        Rect input = new Rect(rect.x, rect.y + 36, rect.width, 48); UiRound(input, Hex("e5eef8"));
        GUIStyle style = UiStyle(23, UiInk); style.padding = new RectOffset(12, 12, 6, 6); style.wordWrap = false;
        style.normal.textColor = style.hover.textColor = style.active.textColor = style.focused.textColor = UiInk;
        style.onNormal.textColor = style.onHover.textColor = style.onActive.textColor = style.onFocused.textColor = UiInk;
        if (control.Length > 0) GUI.SetNextControlName(control);
        bool wasEnabled = GUI.enabled;
        string edited = password ? GUI.PasswordField(input, value, '●', 128, style) : GUI.TextField(input, value, 100, style);
        if (!wasEnabled)
        {
            GUI.enabled = true;
            GUI.Label(input, password ? new string('●', value.Length) : value, style);
            GUI.enabled = false;
        }
        GUI.enabled = wasEnabled;
        return wasEnabled ? edited : value;
    }
    private string AccountFormHint()
    {
        if (!OnlineConfigured) return "Online accounts are not connected. You can play on this device.";
        if (gameOutdated) return UpdateNote;
        if (accountBusy) return "Connecting…";
        if (string.IsNullOrWhiteSpace(accountUsername)) return adultLogin ? "Enter your username or email." : "Enter your student username.";
        if (!adultLogin && accountUsername.Contains("@")) return "For an email address, choose Parent or teacher.";
        if (accountPassword.Length == 0) return "Enter your password to sign in.";
        return "";
    }
    private void DrawAccountScreen()
    {
        if (nicknamePrompt)
        {
            HubHeading("What should we call you?", "Choose a nickname. Keep your real full name private.");
            DrawMenuPilot(new Vector2(762, 345), 0, 1.8f);
            learningProfile.CadetName = AccountField("Nickname", learningProfile.CadetName, new Rect(484, 458, 566, 90));
            if (MenuButton("Let's play", new Rect(484, 602, 566, 72), Cyan, !string.IsNullOrWhiteSpace(learningProfile.CadetName), true)) SaveNickname(); return;
        }
        if (openingProfile || profileChoices != null) { DrawProfileSelection(); return; }
        HubHeading(HoldsAccount ? "Account" : adultLogin ? "Parent or teacher" : "Student sign in",
            HoldsAccount ? "Manage your game sign-in." : adultLogin ? "Create an adult account on the Learning Portal."
            : "Use the username and password from your teacher or parent.");
        if (HoldsAccount)
        {
            UiText("Signed in as " + accountUsername + (SignedIn ? "" : " · Offline"), new Rect(334, 239, 866, 45), 26, true, UiBlue);
            if (!editingAccount || studentAccount || !SignedIn)
            {
                if (accountLearner.Length > 0)
                    UiText("Playing as " + learningProfile.CadetName, new Rect(334, 300, 866, 48), 24, true);
                if (MenuButton("Sign out", new Rect(334, 370, 414, 64), Cyan, !signingOut)) StartCoroutine(SignOutAccount());
                if (!studentAccount && MenuButton("Open Learning Portal", new Rect(786, 370, 414, 64), Gold)) Application.OpenURL(OverviewUrl());
                if (accountLearner.Length > 0) DrawRememberAccount(new Rect(334, 462, 866, 36));
                if (!studentAccount && SignedIn && MenuLink("Edit adult account", new Rect(334, 524, 414, 54)))
                { originalUsername = accountUsername; originalEmail = accountEmail; editingAccount = true; }
                UiText(AccountNoteText, new Rect(334, 600, 866, 93), 22, false, UiMuted);
                return;
            }
            accountUsername = AccountField("Username", accountUsername, new Rect(334, 307, 414, 88));
            accountCurrentPassword = AccountField("Current password", accountCurrentPassword, new Rect(786, 307, 414, 88), true);
            accountPassword = AccountField("New password (12+ characters)", accountPassword, new Rect(334, 416, 414, 88), true);
            accountEmail = AccountField("Parent email", accountEmail, new Rect(786, 416, 414, 88));
            if (MenuButton("Save account changes", new Rect(334, 532, 414, 64), Cyan, !accountBusy, true)) StartCoroutine(ChangeAccount());
            if (MenuButton("Cancel", new Rect(786, 532, 414, 64), Cyan, !accountBusy)) CloseAccountEditor();
            UiText("Change your game name under the astronaut on the home screen.", new Rect(334, 620, 866, 58), 21, false, UiMuted);

        }
        else
        {
            Event submit = Event.current;
            string focused = GUI.GetNameOfFocusedControl();
            if (submit.type == EventType.KeyDown && (submit.keyCode == KeyCode.Return || submit.keyCode == KeyCode.KeypadEnter) &&
                (focused == "AccountIdentity" || focused == "AccountPassword") && !guideOpen && !accountBusy && AccountFormHint().Length == 0)
            {
                submit.Use();
                StartCoroutine(Authenticate());
            }
            bool enabled = GUI.enabled;
            GUI.enabled &= !accountBusy;
            if (MenuTab("Student", new Rect(334, 235, 414, 54), !adultLogin) && adultLogin) SelectLogin(false);
            if (MenuTab("Parent or teacher", new Rect(786, 235, 414, 54), adultLogin) && !adultLogin) SelectLogin(true);
            GUI.enabled &= OnlineConfigured && !gameOutdated;
            accountUsername = AccountField(adultLogin ? "Username or email" : "Student username", accountUsername,
                new Rect(334, 310, 866, 88), control: "AccountIdentity");
            accountPassword = AccountField("Password", accountPassword, new Rect(334, 409, 866, 88), true, "AccountPassword");
            if (adultLogin && googleAvailable)
                parentAccepted = AccountCheck("I am a parent or teacher using Google sign-in.", parentAccepted, new Rect(334, 501, 866, 34));
            DrawRememberAccount(new Rect(334, 541, 866, 34));
            if (MenuButton(accountBusy ? "Connecting…" : "Sign in", new Rect(334, 590, adultLogin && googleAvailable ? 414 : 866, 62),
                Gold, AccountFormHint().Length == 0, true)) StartCoroutine(Authenticate());
            if (adultLogin && googleAvailable && MenuButton("Continue with Google", new Rect(786, 590, 414, 62), Cyan, parentAccepted)) BeginGoogleSignIn();
            GUI.enabled = enabled;
            if (adultLogin)
            {
                if (MenuLink("Open Learning Portal", new Rect(334, 659, 414, 54))) Application.OpenURL(OverviewUrl());
                if (MenuLink("Forgot password?", new Rect(786, 659, 414, 54)) && OnlineConfigured && !accountBusy) StartCoroutine(RecoverAccount());
            }
            else if (MenuLink("Play on this device", new Rect(334, 659, 866, 54)) && !accountBusy) { nicknamePrompt = true; accountNote = ""; }
            if (focusSignIn && Event.current.type == EventType.Repaint)
            {
                GUI.FocusControl("AccountIdentity");
                focusSignIn = false;
            }
        }
        UiText(AccountNoteText.Length > 0 ? AccountNoteText : HoldsAccount ? "" : AccountFormHint(), new Rect(334, 716, 866, 70), 20, false, UiMuted);
    }
    private IEnumerator ChangeAccount()
    {
        accountBusy = true;
        yield return OnlineRequest("/functions/v1/accounts", Body("action", "change", "username", accountUsername, "password", accountPassword, "currentPassword", accountCurrentPassword, "email", accountEmail), text => { accountNote = JsonUtility.FromJson<StarfallAccountReply>(text).message; editingAccount = false; SaveRememberedSession(); });
        accountPassword = accountCurrentPassword = ""; accountBusy = false;
    }
    private IEnumerator RecoverAccount()
    {
        string identity = accountUsername.Trim();
        if (identity.Length == 0) { accountNote = "Enter your username or email first."; yield break; }
        accountBusy = true;
        bool useEmail = identity.Contains("@");
        yield return OnlineRequest("/functions/v1/accounts",
            Body("action", "recover", "email", useEmail ? identity : "", "username", useEmail ? "" : identity),
            _ => accountNote = "If the account exists, a recovery email has been sent.", authenticated:false);
        accountBusy = false;
    }
    private IEnumerator SignOutAccount()
    {
        signingOut = true;
        ForgetRememberedSession();
        // The server only ends a session for a valid token, so an expired one is renewed first. Without
        // internet the sign-in is simply deleted here: keeping it to finish later would leave it on the device.
        if (!SignedIn && accountRefresh.Length > 0)
            yield return OnlineRequest("/auth/v1/token?grant_type=refresh_token", Body("refresh_token", accountRefresh),
                text => UpdateSessionTokens(JsonUtility.FromJson<StarfallSession>(text)), authenticated: false, failed: _ => { });
        if (SignedIn) yield return OnlineRequest("/auth/v1/logout", "{}", null, failed: _ => { });
        ClearAccountSession();
        signingOut = false;
        adultLogin = returnToClassActivities = false;
        accountNote = "Signed out.";
    }
    private void ClearAccountSession()
    {
        FinishPlaySession();
        if (IsLessonExpedition) SaveExpedition();
        SaveLearningProfile();
        ForgetRememberedSession();
        rememberAccount = confirmRestoredSession = false;
        accountToken = accountLearner = accountRefresh = accountEmail = accountUsername = accountPassword = accountCurrentPassword = "";
        studentAccount = nicknamePrompt = editingAccount = openingProfile = parentAccepted = false;
        profileChoices = null; loginRequest++;
        ClearClassActivities();
        ClearAssignedQueue();
        cloudAttempts.Clear(); pendingSnapshot = null;
        learningProfile = new StarfallLearningProfile(); LoadLearningProfile(); learningProfile.Validate(); RestoreProfileMission(); reducedMotion = learningProfile.ReducedMotion; ApplyLivery(); ResetLeaderboard(); accountNote = "Signed out.";
    }
}
