using UnityEngine;

public sealed partial class StarfallPlusGame
{
    private float menuMusicRestore = .32f, menuEffectsRestore = .55f;
    private string menuSaveNote = "";
    private Color menuSaveColor;
    private void SaveMenuPreferences()
    {
        bool profileSaved = SaveLearningProfile(), journalSaved = SavePilotJournal();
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
        HubHeading("Settings", "Adjust movement, answers and sound.");
        UiCard(new Rect(334, 284, 424, 330), Cyan);
        UiText("Play your way", new Rect(358, 297, 376, 34), 26, true);
        UiText("Calmer motion", new Rect(358, 343, 232, 32), 23, true);
        UiText("Quieter effects", new Rect(358, 379, 232, 28), 19, false, UiMuted);
        if (MenuButton(reducedMotion ? "On" : "Off", new Rect(616, 347, 118, 54), Cyan, true, reducedMotion))
        { reducedMotion = !reducedMotion; learningProfile.ReducedMotion = reducedMotion; SaveLearningProfile(); }
        UiText("Blaster aim", new Rect(358, 418, 232, 32), 23, true);
        UiText(pilotJournal.ManualAim
            ? Application.isMobilePlatform ? "Right stick aims · slight aim assist" : "Mouse to aim · hold click to fire"
            : Application.isMobilePlatform ? "Auto-aim and auto-fire" : "Automatically tracks enemies",
            new Rect(358, 453, 242, 40), 18, false, UiMuted);
        if (MenuButton(pilotJournal.ManualAim ? "Manual" : "Auto", new Rect(616, 419, 118, 54), Cyan, true, pilotJournal.ManualAim))
        { pilotJournal.ManualAim = !pilotJournal.ManualAim; SavePilotJournal(); }
        UiText("Your answers", new Rect(358, 496, 240, 32), 23, true);
        UiText("For number puzzles", new Rect(358, 532, 190, 40), 18, false, UiMuted);
        if (MenuButton(learningProfile.TypedAnswers ? "Number pad" : "Choices", new Rect(562, 506, 172, 54), Cyan))
        { learningProfile.TypedAnswers = !learningProfile.TypedAnswers; SaveLearningProfile(); }
        UiCard(new Rect(778, 284, 422, 330), Gold);
        UiText("Music & sound", new Rect(802, 297, 374, 34), 26, true);
        pilotJournal.MusicVolume = DrawMenuVolume("Music", new Rect(802, 349, 374, 90), pilotJournal.MusicVolume, ref menuMusicRestore, Gold);
        pilotJournal.SoundVolume = DrawMenuVolume("Sound effects", new Rect(802, 474, 374, 90), pilotJournal.SoundVolume, ref menuEffectsRestore, Cyan);
        if (relayAudio != null) relayAudio.volume = pilotJournal.SoundVolume;
        UiText(Time.unscaledTime < menuSavedUntil ? menuSaveNote : CanPersistProgress ? "Your adventure is saved on this device." : "This preview keeps your saved adventure safe.", new Rect(334, 639, 566, 58), 21, false, UiMuted);
        if (MenuButton("Save settings", new Rect(926, 635, 274, 68), Cyan, true, true)) SaveMenuPreferences();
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
