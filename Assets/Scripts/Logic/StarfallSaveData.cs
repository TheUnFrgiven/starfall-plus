using System;
using System.Collections.Generic;

// Progress saved on the device with JsonUtility. Field names are the save format: renaming one loses
// that value from existing saves unless a tested migration is added.

// One answer, worked example or help request, kept on the device and sent to the server.
[Serializable]
public sealed class StarfallAttempt
{
    public string Id = Guid.NewGuid().ToString("N"), At = DateTime.UtcNow.ToString("o"), Fact, Kind = "answer";
    public string InputMode, Session, Mode, Activity;
    // Empty on old saved attempts. New answers identify the served assignment or free practice.
    public string Assignment;
    public int Topic, Difficulty, Value, Stage;
    public bool Correct, FirstTry, Hint, Model, Demonstrated, Independent;
    public float Seconds;
}

// The pilot's collection, settings and daily activity.
[Serializable]
public sealed class StarfallActivityDay
{
    public string Date;
    public int Solved, Independent, Supported, Mistakes, Builds, Salvage, Kills, Victories;
}

[Serializable]
public sealed class StarfallPilotJournal
{
    public int Version = 1, Tokens, HighestNight, CleanDefenses, Builds, Salvage, Pulses;
    public string TrackingSince = "";
    public List<string> Achievements = new List<string>();
    public int UnlockRules;
    public int NightsSurvived, MeteorsStopped, LevelsGained, PowerGained, TowerColor;
    public bool TowerBuilt, HasCareer;
    public List<int> TowerColors = new List<int>();
    public List<string> ClaimedStages = new List<string>(), NotifiedStages = new List<string>();
    public List<int> Liveries = new List<int> { 0 };
    public List<StarfallActivityDay> Days = new List<StarfallActivityDay>();
    public int[] Setpoints = new int[6];
    public float SoundVolume = .55f;
    public float MusicVolume = .32f;
    public int MusicSettingsVersion;
    public bool ManualAim;
}
