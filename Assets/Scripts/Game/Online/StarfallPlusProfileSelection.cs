using UnityEngine;

public sealed partial class StarfallPlusGame
{
    private StarfallAccountState profileChoices;
    private int profilePage, loginRequest;
    private const int ProfilesPerPage = 4;
    private string originalUsername, originalEmail;

    private void SelectLogin(bool adult)
    {
        loginRequest++;
        StopLoopbackRedirect();
        oauthVerifier = accountPassword = accountUsername = accountNote = "";
        adultLogin = adult;
        parentAccepted = rememberAccount = false;
        focusSignIn = true;
    }

    private bool HandleAccountBack()
    {
        if (accountBusy || signingOut) return true;
        if (editingAccount) { CloseAccountEditor(); return true; }
        if (profileChoices != null || openingProfile)
        {
            StartCoroutine(SignOutAccount());
            return true;
        }
        if (!HoldsAccount) SelectLogin(false);
        return false;
    }

    private void CloseAccountEditor()
    {
        if (!editingAccount) return;
        editingAccount = false;
        accountUsername = originalUsername;
        accountEmail = originalEmail;
        accountPassword = accountCurrentPassword = "";
    }

    private void DrawProfileSelection()
    {
        HubHeading("Who is playing?", "Choose the child whose progress should be saved.");
        if (openingProfile || signingOut)
        {
            UiText(signingOut ? "Signing out…" : "Opening your profile…", new Rect(334, 306, 866, 60), 24);
            return;
        }
        var children = profileChoices.learners;
        int start = profilePage * ProfilesPerPage;
        for (int i = start; i < children.Length && i < start + ProfilesPerPage; i++)
        {
            var child = children[i];
            if (child == null || string.IsNullOrEmpty(child.id)) continue;
            bool unique = System.Array.FindAll(children, c => c != null && c.nickname == child.nickname).Length == 1;
            string label = unique ? child.nickname : child.nickname + " · Use student login";
            if (!MenuButton(label, new Rect(334, 242 + (i - start) * 80, 866, 65), Cyan, unique && SignedIn)) continue;
            var selected = profileChoices.Resolve(child.id);
            if (selected != null) OpenLearner(selected);
            return;
        }
        if (children.Length > ProfilesPerPage)
        {
            if (MenuButton("Previous", new Rect(334, 569, 414, 55), Cyan, start > 0)) profilePage--;
            if (MenuButton("Next", new Rect(786, 569, 414, 55), Cyan, start + ProfilesPerPage < children.Length)) profilePage++;
        }
        if (MenuLink("Sign out", new Rect(334, 652, 866, 58))) StartCoroutine(SignOutAccount());
    }

    private void OpenLearner(StarfallLearner child)
    {
        if (child == null || accountLearner.Length != 0 || !SignedIn || signingOut) return;
        if (IsLessonExpedition) SaveExpedition();
        SaveLearningProfile();
        profileChoices = null;
        accountLearner = child.id;
        learningProfile = new StarfallLearningProfile();
        LoadLearningProfile();
        learningProfile.Validate();
        RestoreProfileMission();
        reducedMotion = learningProfile.ReducedMotion;
        if (!studentAccount || !learningProfile.LocalNickname) learningProfile.CadetName = child.nickname;
        ApplyLivery();
        LoadAttemptOutbox();
        SaveRememberedSession();
        ClearAssignedQueue();
        learningProfile.WelcomeComplete = true;
        SaveLearningProfile();
        if (returnToClassActivities) { RefreshAssignedQueue(true); OpenClassActivities(); }
        else NavigateHub(HubPage.Home);
        returnToClassActivities = false;
        accountNote = "Signed in.";
    }
}
