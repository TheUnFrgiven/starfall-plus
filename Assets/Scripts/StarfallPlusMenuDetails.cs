using UnityEngine;

public sealed partial class StarfallPlusGame
{
    private float menuMusicRestore = .32f, menuEffectsRestore = .55f;
    private string menuSaveNote = "";
    private Color menuSaveColor;
    private void SaveMenuPreferences()
    {
        learningProfile.CadetName = learningProfile.CadetName.Trim(); learningProfile.Validate();
        bool profileSaved = SaveLearningProfile(), journalSaved = SavePilotJournal();
        if (SignedIn && !studentAccount && accountLearner.Length > 0) StartCoroutine(OnlineRequest("/rest/v1/rpc/rename_learner", Body("learner", accountLearner, "nickname", learningProfile.CadetName), _ => accountNote = "Nickname saved."));
        bool success = profileSaved && journalSaved;
        menuSaveNote = !CanPersistProgress ? "Preferences applied to this preview." : success ? "Preferences saved. You're ready to fly." : "Couldn't save preferences. Please try again.";
        menuSaveColor = !CanPersistProgress || success ? Mint : Ember;
        menuSavedUntil = Time.unscaledTime + 4;
    }
    private static float ToggleMenuVolume(float volume, ref float previous)
    {
        if (volume > .001f) { previous = volume; return 0; }
        return previous;
    }

    private void DrawPolishedSettings()
    {
        HubHeading("Settings", "Choose your nickname, controls, sound and answer style.");
        if (MenuButton("Account", new Rect(1000, 172, 200, 52), Cyan)) NavigateHub(HubPage.Account);
        UiCard(new Rect(334, 240, 866, 100), Cyan);
        UiText("Nickname", new Rect(358, 252, 190, 35), 25, true);
        UiText("Up to 20 letters", new Rect(358, 294, 190, 28), 19, false, UiMuted);
        Rect name = new Rect(568, 258, 608, 63);
        UiRound(name, Hex("e7f0fc"));
        GUIStyle input = UiStyle(28, UiInk); input.padding = new RectOffset(15, 15, 0, 0); input.wordWrap = false;
        Event inputEvent = Event.current;
        bool finishName = menuNameEditing && inputEvent.type == EventType.KeyDown &&
            (inputEvent.keyCode == KeyCode.Return || inputEvent.keyCode == KeyCode.KeypadEnter || inputEvent.keyCode == KeyCode.Escape || inputEvent.character == '\n' || inputEvent.character == '\r');
        if (finishName) inputEvent.Use();
        GUI.SetNextControlName("CadetName");
        Color oldSelection = GUI.skin.settings.selectionColor, oldCursor = GUI.skin.settings.cursorColor;
        GUI.skin.settings.selectionColor = new Color(.2f, .6f, .9f, .3f); GUI.skin.settings.cursorColor = UiBlue;
        learningProfile.CadetName = GUI.TextField(name, learningProfile.CadetName, 20, input);
        GUI.skin.settings.selectionColor = oldSelection; GUI.skin.settings.cursorColor = oldCursor;
        if (finishName) { GUIUtility.keyboardControl = 0; GUI.FocusControl(""); menuNameEditing = false; SaveMenuPreferences(); }
        UiCard(new Rect(334, 362, 424, 330), Cyan);
        UiText("Play your way", new Rect(358, 375, 376, 34), 26, true);
        UiText("Calmer motion", new Rect(358, 421, 232, 32), 23, true);
        UiText("Quieter effects", new Rect(358, 457, 232, 28), 19, false, UiMuted);
        if (MenuButton(reducedMotion ? "On" : "Off", new Rect(616, 425, 118, 54), Cyan, true, reducedMotion))
        { reducedMotion = !reducedMotion; learningProfile.ReducedMotion = reducedMotion; SaveLearningProfile(); }
        UiText("Blaster aim", new Rect(358, 496, 232, 32), 23, true);
        UiText(pilotJournal.ManualAim
            ? Application.isMobilePlatform ? "Right stick to aim and fire" : "Mouse to aim · hold click to fire"
            : Application.isMobilePlatform ? "Auto-fire · right stick overrides" : "Automatically tracks enemies",
            new Rect(358, 531, 242, 40), 18, false, UiMuted);
        if (MenuButton(pilotJournal.ManualAim ? "Manual" : "Auto", new Rect(616, 497, 118, 54), Cyan, true, pilotJournal.ManualAim))
        { pilotJournal.ManualAim = !pilotJournal.ManualAim; SavePilotJournal(); }
        UiText("Your answers", new Rect(358, 574, 240, 32), 23, true);
        UiText("Choose what helps you", new Rect(358, 610, 190, 40), 18, false, UiMuted);
        if (MenuButton(learningProfile.TypedAnswers ? "Number pad" : "Choices", new Rect(562, 584, 172, 54), Cyan))
        { learningProfile.TypedAnswers = !learningProfile.TypedAnswers; SaveLearningProfile(); }
        UiCard(new Rect(778, 362, 422, 306), Gold);
        UiText("Music & sound", new Rect(802, 375, 374, 34), 26, true);
        pilotJournal.MusicVolume = DrawMenuVolume("Music", new Rect(802, 427, 374, 90), pilotJournal.MusicVolume, ref menuMusicRestore, Gold);
        pilotJournal.SoundVolume = DrawMenuVolume("Sound effects", new Rect(802, 552, 374, 90), pilotJournal.SoundVolume, ref menuEffectsRestore, Cyan);
        if (relayAudio != null) relayAudio.volume = pilotJournal.SoundVolume;
        UiText(Time.unscaledTime < menuSavedUntil ? menuSaveNote : CanPersistProgress ? "Your adventure is saved on this device." : "This preview keeps your saved adventure safe.", new Rect(334, 704, 566, 58), 21, false, UiMuted);
        if (MenuButton("Save settings", new Rect(926, 700, 274, 68), Cyan, true, true)) SaveMenuPreferences();
    }

    private float DrawMenuVolume(string label, Rect rect, float value, ref float restoreVolume, Color color)
    {
        UiText(label, new Rect(rect.x, rect.y, 250, 31), 23, true);
        UiText(Mathf.RoundToInt(value * 100) + "%", new Rect(rect.xMax - 78, rect.y, 78, 31), 22, true, UiBlue, TextAnchor.MiddleRight);
        Rect track = new Rect(rect.x, rect.y + 37, rect.width - 106, 54);
        GUIStyle emptyTrack = new GUIStyle(GUIStyle.none) { fixedHeight = 54 };
        GUIStyle emptyThumb = new GUIStyle(GUIStyle.none) { fixedWidth = 34, fixedHeight = 54 };
        GUI.SetNextControlName(label + "Volume"); value = GUI.HorizontalSlider(track, value, 0, 1, emptyTrack, emptyThumb);
        UiRound(new Rect(track.x + 17, track.y + 21, track.width - 34, 12), Hex("d7e3f1"), 6);
        UiRound(new Rect(track.x + 17, track.y + 21, Mathf.Max(12, (track.width - 34) * value), 12), color, 6);
        float at = track.x + 17 + (track.width - 34) * value;
        UiDot(new Vector2(at, track.y + 27), 16, UiBlue); UiDot(new Vector2(at, track.y + 27), 7, Color.white);
        if (value > .001f) restoreVolume = value;
        if (MenuButton(value <= .001f ? "Unmute" : "Mute", new Rect(rect.xMax - 94, rect.y + 37, 94, 54), color)) value = ToggleMenuVolume(value, ref restoreVolume);
        return Mathf.Clamp01(value);
    }

    private void DrawPolishedCollection() => DrawUnlockCollection();
}
