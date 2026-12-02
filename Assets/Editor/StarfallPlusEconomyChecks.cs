#if UNITY_EDITOR
using System;
using System.Reflection;
using UnityEditor;
using UnityEngine;

/// <summary>Checks the actual purchase and claim paths without touching an active player run.</summary>
internal static class StarfallPlusEconomyChecks
{
    private const BindingFlags Private = BindingFlags.Instance | BindingFlags.NonPublic;

    internal sealed class Probe : IDisposable
    {
        private readonly GameObject root = new GameObject("Reward accounting check") { hideFlags = HideFlags.HideAndDontSave };
        private readonly StarfallPlusGame game;
        public Probe() { game = root.AddComponent<StarfallPlusGame>(); Call("CreateNodes"); }
        public object Get(string field) => typeof(StarfallPlusGame).GetField(field, Private).GetValue(game);
        public int Number(string field) => (int)Get(field);
        public string Phase => Get("phase").ToString();
        public void Set(string field, object value) => typeof(StarfallPlusGame).GetField(field, Private).SetValue(game, value);
        public void Enum(string field, string value)
        {
            FieldInfo info = typeof(StarfallPlusGame).GetField(field, Private);
            info.SetValue(game, System.Enum.Parse(info.FieldType, value));
        }
        public object Call(string method, params object[] args) => typeof(StarfallPlusGame).GetMethod(method, Private).Invoke(game, args);
        public void StartUpgrade(string upgrade) => Call("StartUpgrade", System.Enum.Parse(typeof(StarfallPlusGame).GetNestedType("Upgrade", BindingFlags.NonPublic), upgrade));
        public void Quiz(string upgrade)
        {
            Enum("selectedUpgrade", upgrade); Enum("phase", "Quiz"); Set("questionAttempts", 0);
            Set("questionSupported", false); Set("questionExplained", false); Set("questionResolved", false); Set("learningPractice", false);
            FieldInfo field = typeof(StarfallPlusGame).GetField("question", Private);
            object question = Activator.CreateInstance(field.FieldType);
            field.FieldType.GetField("Text").SetValue(question, "2 + 3 = ?");
            field.FieldType.GetField("Answer").SetValue(question, 5);
            field.FieldType.GetField("Choices").SetValue(question, new[] { 5, 6, 7, 8 });
            field.SetValue(game, question);
        }
        public void Dispose()
        {
            var pixel = Get("pixel") as Texture2D;
            if (pixel != null) { Set("pixel", null); UnityEngine.Object.DestroyImmediate(pixel); }
            UnityEngine.Object.DestroyImmediate(root);
        }
    }

    private static void Require(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }

    [MenuItem("Starfall/Check Upgrade and Reward Accounting")]
    public static void Run()
    {
        UnityEngine.Random.State previousRandom = UnityEngine.Random.state;
        try
        {
            CheckAll();
            if (Application.isBatchMode) EditorApplication.Exit(0);
        }
        catch (Exception exception)
        {
            Debug.LogException(exception);
            if (Application.isBatchMode) EditorApplication.Exit(1);
            else throw;
        }
        finally { UnityEngine.Random.state = previousRandom; }
    }

    internal static void CheckAll()
    {
        CheckPurchase(); CheckRetriesAndFailure(); CheckParkedEquipment();
        CheckRigAndSingleCollection(); CheckWaveClaims(); CheckExpeditionModes(); CheckLessonBalance();
        Debug.Log("STARFALL ECONOMY CHECKS PASSED: purchases, guided retries, parked legacy equipment, Infinite salvage, single reward claims, separate lesson saves and lesson raid balance.");
    }

    private static void CheckPurchase()
    {
        using (var p = new Probe())
        {
            p.Set("alloy", 4); p.Set("crystal", 1); p.Quiz("IonTurret"); p.Call("Answer", 0);
            Require(p.Number("alloy") == 1 && p.Number("crystal") == 0, "A Tower must cost exactly 3 metal and 1 crystal.");
            Require(p.Number("turretCount") == 1 && p.Phase == "UpgradeReveal", "A correct answer must install visible hardware and enter its reveal.");
            p.Call("Answer", 0);
            Require(p.Number("turretCount") == 1 && p.Number("alloy") == 1, "The same answer must not grant a second installation.");
        }
    }

    private static void CheckRetriesAndFailure()
    {
        using (var p = new Probe())
        {
            p.Set("alloy", 4); p.Set("crystal", 1); p.Quiz("IonTurret"); p.Call("Answer", 1);
            Require(p.Number("alloy") == 4 && p.Number("crystal") == 1 && p.Number("turretCount") == 0, "Wrong answers must not consume materials or install hardware.");
            p.Call("Answer", 0);
            Require(p.Number("alloy") == 1 && p.Number("crystal") == 0, "A retry success must install at normal cost without a perfect bonus.");
        }
        using (var p = new Probe())
        {
            p.Set("alloy", 4); p.Set("crystal", 1); p.Quiz("IonTurret");
            p.Call("Answer", 1); p.Call("Answer", 1);
            Require(p.Phase == "Quiz" && (bool)p.Get("questionExplained") && p.Number("alloy") == 4 && p.Number("crystal") == 1, "A second mistake must show the worked example without spending materials.");
            p.Call("FinishLearningResolution");
            Require(p.Phase == "Quiz" && p.Number("turretCount") == 0 && p.Number("alloy") == 4, "A worked example cannot install hardware.");
            p.Set("alloy", 2); p.Set("crystal", 1); p.Quiz("IonTurret"); p.Call("Answer", 0);
            Require(p.Number("turretCount") == 0 && p.Number("alloy") == 2, "Insufficient resources must never grant an upgrade or bonus.");
        }
    }

    private static void CheckParkedEquipment()
    {
        using (var p = new Probe())
        {
            var saves = (System.Collections.IDictionary)p.Get("sessionExpeditions");
            Type saveType = typeof(StarfallPlusGame).GetNestedType("ExpeditionSave", BindingFlags.NonPublic);
            saves[-1] = JsonUtility.FromJson(
                "{\"Version\":1,\"Night\":4,\"CoreMaxHp\":100,\"CoreHp\":100,\"Alloy\":40,\"Crystal\":20,\"Turrets\":1,\"Shields\":2,\"ShieldMastery\":3,\"ShieldRules\":1,\"ShieldHp\":78,\"Drones\":6}", saveType);
            p.Call("LoadExpedition");
            foreach (int mode in new[] { -1, 0 })
            {
                p.Call("PlayExpedition", mode);
                p.Set("turretCount", 1);
                p.StartUpgrade("CoreShield"); p.StartUpgrade("OrbitDrones");
                Require(p.Phase == "Day", "Shield and Drone purchases must be blocked in both modes.");
            }

            p.Call("PlayExpedition", -1);
            Require(p.Number("shieldLevels") == 2 && p.Number("shieldMastery") == 3 && p.Number("shieldHp") == 78 &&
                p.Number("droneLevels") == 6, "Legacy equipment should keep its saved ranks and charge.");
            p.Call("LaunchWarnedRaid"); p.Call("BeginWave");
            p.Set("pilotPosition", new Vector2(640, 500));
            p.Call("ApplyShipDamage", 12);
            p.Call("UpdateAscension", .1f);
            Require(p.Number("coreHp") == 88 && p.Number("shieldHp") == 78, "Dormant Shield must neither absorb damage nor lose charge.");
            Require(((System.Collections.IList)p.Get("bolts")).Count == 0 && (float)p.Get("droneTimer") == 0, "Dormant Drones must never fire.");
        }
    }

    private static void CheckRigAndSingleCollection()
    {
        using (var p = new Probe())
        {
            p.Set("turretCount", 1); p.Set("alloy", 3); p.Set("crystal", 2); p.Quiz("SalvageRig"); p.Call("Answer", 0);
            p.Set("pilotPosition", NodePosition(p, 0)); p.Call("CollectNearbyNodes");
            Require(p.Number("salvageLevels") == 1 && p.Number("alloy") == 4, "Rig must increase an uncollected alloy cache from 3 to 4 immediately.");
            p.Call("CollectNearbyNodes");
            Require(p.Number("alloy") == 4, "A cache must be credited only once.");
            p.Set("pilotPosition", NodePosition(p, 1)); p.Call("CollectNearbyNodes");
            Require(p.Number("crystal") == 3, "Rig must increase an uncollected crystal cache from 2 to 3.");
        }
    }

    private static Vector2 NodePosition(Probe p, int index)
    {
        object node = ((System.Collections.IList)p.Get("nodes"))[index];
        return (Vector2)node.GetType().GetField("Position").GetValue(node);
    }

    private static void CheckWaveClaims()
    {
        foreach (bool clean in new[] { true, false })
        {
            using (var p = new Probe())
            {
                p.Enum("phase", "Night"); p.Set("night", 1); p.Set("alloy", 2); p.Set("crystal", 1);
                p.Set("coreHp", clean ? 100 : 88); p.Set("waveCoreHit", !clean); p.Call("BeginDawn");
                Require(p.Number("alloy") == 2 && p.Number("crystal") == 1 && p.Phase == "Dawn", "Wave supplies must wait on the claim screen.");
                Require(p.Number("dawnAlloyReward") == 4 && p.Number("dawnCrystalReward") == (clean ? 2 : 1), "Wave reward must include exactly one crystal bonus only for a clean defense.");
                p.Call("ClaimWaveRewards");
                Require(p.Number("alloy") == 6 && p.Number("crystal") == (clean ? 3 : 2) && p.Number("night") == 2, "Claim must apply the displayed amounts and advance one day.");
                p.Call("ClaimWaveRewards");
                Require(p.Number("alloy") == 6 && p.Number("night") == 2, "A second claim must not award again or advance another day.");
            }
        }
    }

    private static bool TryBuy(Probe p, string upgrade)
    {
        p.StartUpgrade(upgrade);
        if (p.Phase != "Quiz") return false;
        var question = (StarfallQuestion)p.Get("learningQuestion");
        p.Call("SubmitLearningValue", question.Answer);
        Require(p.Phase == "UpgradeReveal", "The correct answer must complete the purchase.");
        p.Enum("phase", "Day");
        return true;
    }

    private static void Buy(Probe p, string upgrade) =>
        Require(TryBuy(p, upgrade), upgrade + " must be affordable in the pacing fixture.");

    private static void CheckExpeditionModes()
    {
        using (var p = new Probe())
        {
            var saves = (System.Collections.IDictionary)p.Get("sessionExpeditions");
            Type saveType = typeof(StarfallPlusGame).GetNestedType("ExpeditionSave", BindingFlags.NonPublic);
            saves[-1] = JsonUtility.FromJson("{\"Version\":1,\"Night\":11,\"CoreMaxHp\":100,\"CoreHp\":73,\"Turrets\":4,\"TurretMastery\":3,\"Alloy\":75,\"Crystal\":50}", saveType);
            p.Call("LoadExpedition");
            Require(p.Number("coreHp") == 73 && p.Number("alloy") == 75 && p.Number("turretUpgrades") == 0,
                "A legacy Infinite save must load without losing materials or health.");
            int before = (int)p.Call("TowerDamage", 0);
            Buy(p, "IonTurret");
            Require((int)p.Call("TowerDamage", 0) == before + 2 && (int)p.Call("TowerDamage", 1) == before,
                "After all sites are built, each Infinite purchase must improve one Tower.");
            p.Call("PlayExpedition", 13);
            Require(p.Number("night") == 1 && p.Number("alloy") == 9 &&
                ((System.Collections.IList)p.Get("nodes")).Count == 0, "Lesson must start with one delivery and no scattered supplies.");
            p.Set("turretCount", 1);
            p.StartUpgrade("SalvageRig");
            Require(p.Phase == "Day" && p.Number("salvageLevels") == 0, "Direct upgrade commands must block the Collector in a lesson.");
            p.StartUpgrade("PlasmaRifle");
            Require(((StarfallQuestion)p.Get("learningQuestion")).Lesson == 13, "Purchases must use the selected maths topic.");
            p.Call("SubmitLearningValue", ((StarfallQuestion)p.Get("learningQuestion")).Answer);
            Require(p.Number("alloy") == 6, "Lessons must only add supplies from deliveries and wins.");
            p.Enum("phase", "Night");
            p.Set("night", 3);
            p.Call("BeginDawn");
            p.Call("PlayExpedition", -1);
            Require(p.Number("night") == 11 && p.Number("turretMastery") == 3 && p.Number("turretUpgrades") == 1 &&
                ((System.Collections.IList)p.Get("nodes")).Count == 4, "Switching back must preserve the Infinite ship, Towers and field supplies.");
            saves[13] = JsonUtility.FromJson(JsonUtility.ToJson(saves[13]), saveType);
            p.Call("PlayExpedition", 13);
            Require(p.Phase == "Dawn" && p.Number("alloy") == 6, "An unclaimed final reward must survive a mode switch.");
            p.Call("ClaimWaveRewards"); p.Call("ClaimWaveRewards");
            Require(p.Phase == "Victory" && p.Number("night") == 3 && p.Number("alloy") == 12, "Final reward must pay once and end the mission.");
            p.Call("PlayExpedition", 0);
            Require(p.Number("night") == 1 && p.Number("alloy") == 9 && p.Number("turretCount") == 0, "Topics must have separate ships.");
            p.Call("PlayExpedition", 13);
            Require(p.Phase == "Victory" && p.Number("alloy") == 12, "Completed missions must reopen at the finish screen.");
        }
    }

    private static void CheckLessonBalance()
    {
        string[][] upgrades =
        {
            new[] { "IonTurret", "IonTurret" },
            new[] { "IonTurret", "PlasmaRifle" },
            new[] { "IonTurret", "PlasmaRifle", "Regeneration" }
        };
        for (int seed = 0; seed < 9; seed++)
        {
            UnityEngine.Random.InitState(seed);
            using (var p = new Probe())
            {
                p.Call("PlayExpedition", 0);
                p.Set("pilotPosition", new Vector2(640, 500));
                foreach (string upgrade in upgrades[seed % upgrades.Length]) Buy(p, upgrade);
                for (int day = 1; day <= 3; day++)
                {
                    if (day > 1)
                    {
                        Buy(p, "IonTurret");
                        if (day == 3 && seed % upgrades.Length != 0) Buy(p, "PlasmaRifle");
                    }
                    p.Call("LaunchWarnedRaid"); p.Call("BeginWave");
                    int steps = 0;
                    while (p.Phase == "Night" && steps < 1800) { p.Call("UpdateNight", 1f / 30); steps++; }
                    Debug.Log("Lesson raid seed=" + seed + " night=" + day + " health=" + p.Number("coreHp") + " seconds=" + (steps / 30f).ToString("F1"));
                    Require(p.Phase == "Dawn" && p.Number("coreHp") > 0, "Lesson must be winnable within a minute with normal supplies.");
                    int metal = p.Number("alloy") + p.Number("dawnAlloyReward") + (day < 3 ? 4 : 0);
                    p.Call("ClaimWaveRewards"); p.Call("ClaimWaveRewards");
                    Require(p.Number("alloy") == metal, "A raid and its next delivery must pay exactly once.");
                }
                Require(p.Phase == "Victory", "The third win must finish the mission.");
            }
        }
    }
    internal static void CheckInfiniteProgression()
    {
        for (int seed = 0; seed < 2; seed++)
        {
            UnityEngine.Random.InitState(seed + 82);
            using (var p = new Probe())
            {
                p.Set("pilotPosition", new Vector2(640, 500));
                for (int day = 1; day <= 12; day++)
                {
                    foreach (object node in (System.Collections.IList)p.Get("nodes")) p.Call("CollectSalvage", node);
                    while (p.Number("turretCount") < 4 && TryBuy(p, "IonTurret")) { }
                    if (day > 1)
                    {
                        if (p.Number("salvageLevels") == 0) TryBuy(p, "SalvageRig");
                        if (p.Number("regenerationLevels") < (day + 1) / 3) TryBuy(p, "Regeneration");
                        if (p.Number("turretCount") == 4 && p.Number("turretUpgrades") < p.Number("rifleLevels"))
                            TryBuy(p, "IonTurret");
                        TryBuy(p, "PlasmaRifle");
                    }

                    p.Call("LaunchWarnedRaid"); p.Call("BeginWave");
                    int steps = 0;
                    while (p.Phase == "Night" && steps < 5400) { p.Call("UpdateNight", 1f / 30); steps++; }
                    Debug.Log("Infinite progression seed=" + seed + " night=" + day + " health=" + p.Number("coreHp") +
                        " meteors=" + p.Number("enemyCountToSpawn") + " seconds=" + (steps / 30f).ToString("F1"));
                    Require(p.Phase == "Dawn" && p.Number("coreHp") > 0,
                        "Infinite progression stalled before dawn with purchasable active equipment.");
                    p.Call("ClaimWaveRewards");
                }
            }
        }
    }

}
#endif
