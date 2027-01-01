using System;
using System.Collections.Generic;
using System.IO;
using UnityEngine;

public sealed partial class StarfallPlusGame
{
    private int astronautLevel = 1, experience, lifetimeKills;
    private int rifleLevels, droneLevels, regenerationLevels;
    private int turretUpgrades, totalCalibrationAlloy; // Keep the historical rebate total in v1 saves.
    private int turretMastery, shieldMastery, salvageMastery, lastMilestoneNight;
    private float droneTimer, regenerationCharge;
    private int ExperienceNeeded => 35 + astronautLevel * 20;
    private int RifleDamage => 1 + rifleLevels + (astronautLevel - 1) / 3;
    private int RifleStreams => Mathf.Min(5, 1 + rifleLevels);
    private int TurretDamage => 2 + turretMastery * 2 + (astronautLevel - 1) / 4;
    // New ranks rotate through the four Towers. Legacy shared ranks remain baked into old saves.
    private int TowerRank(int index) => turretMastery + turretUpgrades / turretPads.Count + (index < turretUpgrades % turretPads.Count ? 1 : 0);
    private int TowerDamage(int index) => TurretDamage + 2 * (TowerRank(index) - turretMastery);
    private float TowerFireInterval(int index) => Mathf.Max(.09f, .32f / (1 + TowerRank(index) * .1f));
    private int AscensionPower => astronautLevel + rifleLevels + (DronesEnabled ? droneLevels : 0) + regenerationLevels;
    private int CrowdLimit => Mathf.Min(900, 280 + night * 40);
    private int SalvageAmount(SalvageNode node) => node.Amount + UpgradeLevel(Upgrade.SalvageRig) + night / 3;
    private const int InfiniteExpedition = -1;
    // Infinite is switched off for now: no menu or key leads to it. Its code, saves and unlocks stay,
    // so setting this to true brings it back.
    private static bool InfiniteEnabled => false;
    private const int LessonNightCount = 5;
    private int expeditionLesson = InfiniteExpedition;
    private bool IsLessonExpedition => expeditionLesson != InfiniteExpedition;
    private int ExpeditionTopic => IsLessonExpedition ? expeditionLesson : learningProfile.ActiveLesson;
    private readonly Dictionary<int, ExpeditionSave> sessionExpeditions = new Dictionary<int, ExpeditionSave>();
    private string ExpeditionPath => Path.Combine(Application.persistentDataPath,
        IsLessonExpedition ? "starfall-lesson-" + expeditionLesson + "-v1.json" : "starfall-expedition-v1.json");

    private void PlayExpedition(int lesson)
    {
        FinishPlaySession();
        bool restartLesson = IsLessonExpedition && lesson == expeditionLesson;
        if (lesson != expeditionLesson || restartLesson)
        {
            SaveExpedition();
            expeditionLesson = lesson;
            ResetExpeditionField();
            CreateNodes();
            // Choosing a lesson is an explicit new run. Do not reload its old
            // completion/progress snapshot; startup still resumes saves normally.
            // Infinite is one long run, so returning to it continues its save.
            if (!IsLessonExpedition) LoadExpedition();
            if (IsLessonExpedition && learningProfile.GuideStep == 2) GuideAdvance(3);
            InitializeGuide();
            worldCamera = pilotPosition + new Vector2(0, -65);
            SaveExpedition();
        }
        ResumeExpedition();
    }

    private void ResetExpeditionField()
    {
        ResetCombatState();
        meteors.Clear(); bolts.Clear(); sparks.Clear(); alloyDrops.Clear(); pickupEffects.Clear();
        ClearTouchControls();
        raidBriefOpen = buildPanelOpen = learningPanelOpen = false;
        phase = Phase.Day;
        resourceQuestion = false;
        selectedUpgrade = Upgrade.IonTurret;
        night = astronautLevel = 1;
        coreHp = coreMaxHp = 100;
        shieldHp = score = experience = lifetimeKills = correctAnswers = totalCalibrationAlloy = mathStreak = 0;
        turretCount = shieldLevels = salvageLevels = turretUpgrades = turretMastery = shieldMastery = salvageMastery = 0;
        rifleLevels = droneLevels = regenerationLevels = lastMilestoneNight = tutorialStep = 0;
        dawnAlloyReward = dawnCrystalReward = waveMeteorsDestroyed = enemyCountToSpawn = 0;
        dawnRewardsPending = dawnCleanDefense = waveCoreHit = false;
        dashCooldown = droneTimer = regenerationCharge = rewardHudFlash = hurtFlash = incomingBannerTimer = 0;
        pulseAge = 10; pulseCharge = 35; pilotTargetId = 0; lastMoveDirection = Vector2.down;
        pilotPosition = NearestDeckPosition(DeckPoint(640, 537) - new Vector2(0, 30));
        if (IsLessonExpedition)
        {
            alloy = 9; crystal = 5;
            notice = "Day 1 supplies delivered. Build a Tower to get started."; noticeTimer = 5;
        }
        else { alloy = 6; crystal = 0; noticeTimer = 0; }
    }

    [Serializable]
    private sealed class ExpeditionSave
    {
        public int Version = 1, Night, Alloy, Crystal, CoreHp, CoreMaxHp, Score, Turrets, Shields, Rigs;
        public int ShieldRules, ShieldHp, WorldLayout;
        public int Level, Experience, Kills, Rifle, Drones, Regeneration, TurretMastery, ShieldMastery, SalvageMastery;
        public int Calibrations, CalibrationAlloy, Tutorial, LastMilestone, RewardAlloy, RewardCrystal, WaveKills, WaveTotal;
        public int TowerUpgrades, LessonNumber;
        public bool Dawn, Clean, LessonComplete;
        public bool[] Collected;
        public float PilotX, PilotY;
    }

    private void SaveExpedition()
    {
        SavePilotJournal(); QueueGameSnapshot();
        Phase savedPhase = studySession ? studyReturnPhase : phase;
        bool battle = swarmCheckpointReady && (savedPhase == Phase.Night || savedPhase == Phase.Warning || savedPhase == Phase.Defeat);
        var save = new ExpeditionSave {
            LessonNumber = expeditionLesson + 1, Night = night, Alloy = alloy, Crystal = crystal, CoreHp = battle ? checkpointCoreHp : coreHp, CoreMaxHp = coreMaxHp,
            WorldLayout = 2, ShieldRules = 1, ShieldHp = battle ? checkpointShieldHp : shieldHp,
            Score = battle ? checkpointScore : score, Turrets = turretCount, Shields = shieldLevels, Rigs = salvageLevels,
            Level = astronautLevel, Experience = experience,
            Kills = lifetimeKills, Rifle = rifleLevels, Drones = droneLevels, Regeneration = regenerationLevels,
            TurretMastery = turretMastery, TowerUpgrades = turretUpgrades, ShieldMastery = shieldMastery, SalvageMastery = salvageMastery,
            Calibrations = correctAnswers, CalibrationAlloy = totalCalibrationAlloy, Tutorial = tutorialStep, LastMilestone = lastMilestoneNight,
            LessonComplete = IsLessonExpedition && savedPhase == Phase.Victory,
            Dawn = savedPhase == Phase.Dawn && dawnRewardsPending, Clean = dawnCleanDefense, RewardAlloy = dawnAlloyReward,
            RewardCrystal = dawnCrystalReward, WaveKills = waveMeteorsDestroyed, WaveTotal = enemyCountToSpawn,
            PilotX = pilotPosition.x, PilotY = pilotPosition.y, Collected = nodes.ConvertAll(n => n.Collected).ToArray()
        };
        sessionExpeditions[expeditionLesson] = save;
        if (IsLessonExpedition)
        {
            // The original per-topic files are shared by the device. Never infer ownership
            // from the newest file on a classroom computer.
            learningProfile.MissionCheckpoint = save.LessonComplete || savedPhase == Phase.Defeat
                ? null : JsonUtility.ToJson(save);
            SaveLearningProfile();
        }
        if (!CanPersistProgress) return;
        try
        {
            Directory.CreateDirectory(Application.persistentDataPath);
            File.WriteAllText(ExpeditionPath + ".tmp", JsonUtility.ToJson(save, true));
            if (File.Exists(ExpeditionPath)) File.Replace(ExpeditionPath + ".tmp", ExpeditionPath, null);
            else File.Move(ExpeditionPath + ".tmp", ExpeditionPath);
        }
        catch (Exception e) { Debug.LogWarning("Expedition save unavailable: " + e.GetType().Name); }
    }

    private void RestoreProfileMission()
    {
        ExpeditionSave checkpoint = null;
        if (!string.IsNullOrEmpty(learningProfile.MissionCheckpoint))
        {
            try { checkpoint = JsonUtility.FromJson<ExpeditionSave>(learningProfile.MissionCheckpoint); }
            catch (ArgumentException) { Debug.LogWarning("Invalid mission checkpoint."); }
        }
        bool valid = checkpoint != null && checkpoint.Version == 1 && checkpoint.CoreMaxHp >= 100 &&
            checkpoint.Night >= 1 && checkpoint.Night <= LessonNightCount && !checkpoint.LessonComplete &&
            checkpoint.LessonNumber > 0 && checkpoint.LessonNumber <= StarfallCurriculum.Names.Length;
        if (!valid && !IsLessonExpedition) return;
        expeditionLesson = valid ? checkpoint.LessonNumber - 1 : InfiniteExpedition;
        if (valid) sessionExpeditions[expeditionLesson] = checkpoint;
        ResetExpeditionField();
        CreateNodes();
        LoadExpedition();
        worldCamera = pilotPosition;
    }

    private void LoadExpedition()
    {
        try
        {
            if (!sessionExpeditions.TryGetValue(expeditionLesson, out ExpeditionSave save))
            {
                if (!CanPersistProgress || !File.Exists(ExpeditionPath)) return;
                save = JsonUtility.FromJson<ExpeditionSave>(File.ReadAllText(ExpeditionPath));
            }
            if (save == null || save.Version != 1 || save.CoreMaxHp < 100 || save.Night < 1) return;
            night = Mathf.Clamp(save.Night, 1, IsLessonExpedition ? LessonNightCount : 100000); alloy = Mathf.Max(0, save.Alloy); crystal = Mathf.Max(0, save.Crystal);
            coreMaxHp = Mathf.Clamp(save.CoreMaxHp, 100, 10000000); coreHp = Mathf.Clamp(save.CoreHp, 1, coreMaxHp);
            score = Mathf.Max(0, save.Score); turretCount = Mathf.Clamp(save.Turrets, 0, 4);
            if (turretCount == 0 && alloy < 3) alloy = 6;
            shieldLevels = Mathf.Clamp(save.Shields, 0, 2); salvageLevels = Mathf.Clamp(save.Rigs, 0, 2);
            astronautLevel = Mathf.Clamp(save.Level, 1, 10000); experience = Mathf.Clamp(save.Experience, 0, ExperienceNeeded - 1);
            lifetimeKills = Mathf.Max(0, save.Kills);
            rifleLevels = Mathf.Clamp(save.Rifle, 0, 10000); droneLevels = Mathf.Clamp(save.Drones, 0, 10000);
            regenerationLevels = Mathf.Clamp(save.Regeneration, 0, 10000);
            turretMastery = Mathf.Clamp(save.TurretMastery, 0, 10000); shieldMastery = Mathf.Clamp(save.ShieldMastery, 0, 10000);
            turretUpgrades = Mathf.Clamp(save.TowerUpgrades, 0, 40000);
            salvageMastery = Mathf.Clamp(save.SalvageMastery, 0, 10000); lastMilestoneNight = Mathf.Max(0, save.LastMilestone);
            shieldHp = save.ShieldRules == 0 ? ShieldCapacity : Mathf.Clamp(save.ShieldHp, 0, ShieldCapacity);
            correctAnswers = Mathf.Max(0, save.Calibrations); totalCalibrationAlloy = Mathf.Max(0, save.CalibrationAlloy);
            tutorialStep = Mathf.Clamp(save.Tutorial, 0, 2); showTutorial = !learningProfile.TutorialComplete;
            Vector2 savedPosition = new Vector2(save.PilotX, save.PilotY);
            if (save.WorldLayout < 2) savedPosition = new Vector2(640, 360) + (savedPosition - new Vector2(640, 360)) * 2;
            pilotPosition = NearestDeckPosition(savedPosition);
            if (save.Collected != null) for (int i = 0; i < Mathf.Min(nodes.Count, save.Collected.Length); i++) nodes[i].Collected = save.Collected[i];
            if (IsLessonExpedition && save.LessonComplete) phase = Phase.Victory;
            else if (save.Dawn)
            {
                phase = Phase.Dawn; dawnRewardsPending = true; dawnCleanDefense = save.Clean;
                dawnAlloyReward = Mathf.Max(0, save.RewardAlloy); dawnCrystalReward = Mathf.Max(0, save.RewardCrystal);
                waveMeteorsDestroyed = Mathf.Max(0, save.WaveKills); enemyCountToSpawn = Mathf.Max(0, save.WaveTotal);
            }
            notice = "Expedition resumed. Your astronaut, defenses and materials are kept."; noticeTimer = 6;
        }
        catch (Exception e) { Debug.LogWarning("Expedition could not be resumed: " + e.GetType().Name); }
    }

    private void OnApplicationQuit() { FinishPlaySession(); SaveLearningProfile(); SaveExpedition(); }
    private void OnApplicationPause(bool paused)
    {
        if (!paused) { RequestQueueUpdate(); return; }
        FlushPlaySessionTime();
        ClearTouchControls();
        if (Application.isMobilePlatform) PauseForMobileInterruption();
        SaveLearningProfile(); SaveExpedition();
    }

    private void EarnCombatExperience(Meteor enemy)
    {
        lifetimeKills++; pilotJournal.MeteorsStopped++;
        ActivityToday().Kills++;
        DropAlloy(enemy);
        experience += enemy.MaxHp >= 6 ? 3 : enemy.MaxHp >= 3 ? 2 : 1;
        while (experience >= ExperienceNeeded)
        {
            experience -= ExperienceNeeded; astronautLevel++; pilotJournal.LevelsGained++; pilotJournal.PowerGained++;
        }
    }

    private void UpdateAscension(float dt)
    {
        if (phase != Phase.Night) return;
        if (regenerationLevels > 0)
        {
            regenerationCharge += dt * regenerationLevels * Mathf.Max(1, coreMaxHp * .004f);
            int repair = Mathf.FloorToInt(regenerationCharge);
            if (repair > 0) { coreHp = Mathf.Min(coreMaxHp, coreHp + repair); regenerationCharge -= repair; }
        }
        if (!DronesEnabled) return;
        droneTimer -= dt;
        if (droneLevels == 0 || droneTimer > 0) return;
        droneTimer = Mathf.Max(.12f, .55f / (1 + droneLevels * .15f));
        int count = Mathf.Min(8, 1 + droneLevels);
        for (int i = 0; i < count; i++)
        {
            Vector2 origin = DronePosition(i, count);
            Meteor target = FindTarget(origin, 330);
            if (target == null || bolts.Count >= 240) continue;
            bolts.Add(new Bolt { Position = origin, Direction = (target.Position - origin).normalized, Speed = 1000,
                Damage = 1 + droneLevels + astronautLevel / 5, Color = Mint, Life = .65f,
                Pierces = Mathf.Min(12, 2 + droneLevels / 2), SplashRadius = droneLevels >= 5 ? 30 : 0 });
        }
    }

    private Vector2 DronePosition(int i, int count)
    {
        float angle = corePulse * 1.8f + i * Mathf.PI * 2 / count;
        return pilotPosition + new Vector2(Mathf.Cos(angle), Mathf.Sin(angle)) * (65 + Mathf.Min(12, droneLevels) * 4);
    }

    private void DrawAscensionEffects()
    {
        int count = !DronesEnabled || droneLevels == 0 ? 0 : Mathf.Min(8, droneLevels + 1);
        for (int i = 0; i < count; i++)
        {
            Vector2 at = DronePosition(i, count);
            DrawPixelEllipse(at + new Vector2(0, 12), 16, 5, new Color(.02f, .05f, .1f, .45f));
            DrawTrimmedSprite(droneArt, droneArtUv, at, 30, Color.white);
            if (droneTimer > .45f) PixelSpark(at + new Vector2(0, 10), 5, Cyan);
        }
    }

    private void RecordContinuousMilestone()
    {
        if (IsLessonExpedition || night % 3 != 0 || night <= lastMilestoneNight) return;
        lastMilestoneNight = night;
        int lesson = learningProfile.ActiveLesson;
        learningProfile.Wins[lesson]++;
        AdvanceLearningInPlace();
        SaveLearningProfile();
    }

    private void AdvanceLearningInPlace()
    {
        learningProfile.UpdateUnlocks();
        int lesson = learningProfile.ActiveLesson;
        if (lesson < StarfallCurriculum.Names.Length - 1 && learningProfile.Evidence[lesson] >= 2 && learningProfile.Wins[lesson] > 0)
        {
            learningProfile.ActiveLesson = Mathf.Max(lesson, learningProfile.UnlockedLesson);
            learningFeedback = "New math topic unlocked. Your astronaut and equipment are kept.";
        }
    }
}
