using System;
using UnityEngine;

public sealed partial class StarfallPlusGame
{
    private Texture2D shieldTexture, salvageRigTexture;
    private Rect turretUv, shieldUv, salvageRigUv;
    private readonly Vector2[] shieldPads = { DeckPoint(188, 360), DeckPoint(1090, 360) };
    private readonly Vector2[] salvagePads = { DeckPoint(640, 86), DeckPoint(640, 715) };
    private readonly float[] turretFireTimers = new float[4];
    private readonly float[] turretMuzzleFlash = new float[4];
    private Vector2 installationPosition;
    private string installationAfter;
    private float installationAge, rewardHudFlash;
    private int waveStartHp, waveMeteorsDestroyed, dawnAlloyReward, dawnCrystalReward;
    private bool dawnCleanDefense, dawnRewardsPending, waveCoreHit;

    private static readonly bool ShieldEnabled = false;
    private static readonly bool DronesEnabled = false;
    private static bool IsEquipmentEnabled(Upgrade upgrade) =>
        (upgrade != Upgrade.CoreShield || ShieldEnabled) && (upgrade != Upgrade.OrbitDrones || DronesEnabled);

    private static readonly Upgrade[] InfiniteUpgrades = Array.FindAll(
        new[] { Upgrade.IonTurret, Upgrade.CoreShield, Upgrade.SalvageRig, Upgrade.PlasmaRifle, Upgrade.OrbitDrones, Upgrade.Regeneration }, IsEquipmentEnabled);
    private static readonly Upgrade[] LessonUpgrades = Array.FindAll(InfiniteUpgrades, upgrade => upgrade != Upgrade.SalvageRig);
    private static readonly Upgrade[] HardwareUpgrades = { Upgrade.IonTurret, Upgrade.CoreShield, Upgrade.SalvageRig };
    private Upgrade[] AvailableUpgrades => IsLessonExpedition ? LessonUpgrades : InfiniteUpgrades;
    private bool IsUpgradeAvailable(Upgrade upgrade) => IsEquipmentEnabled(upgrade) && (!IsLessonExpedition || upgrade != Upgrade.SalvageRig);

    private void LoadUpgradeArtwork()
    {
        shieldTexture = Resources.Load<Texture2D>("Art/ShieldGenerator");
        salvageRigTexture = Resources.Load<Texture2D>("Art/SalvageRig");
        turretUv = TrimTransparentBorder(turretTexture, new Rect(0, 0, 1, 1));
        shieldUv = TrimTransparentBorder(shieldTexture, new Rect(0, 0, 1, 1));
        salvageRigUv = TrimTransparentBorder(salvageRigTexture, new Rect(0, 0, 1, 1));
    }

    private void UpgradeCost(Upgrade upgrade, out int alloyCost, out int crystalCost)
    {
        int level = UpgradeLevel(upgrade);
        if (upgrade == Upgrade.IonTurret && level == 0)
        {
            alloyCost = 3;
            crystalCost = 1;
            return;
        }
        long rank = Math.Min(level, 10000);
        alloyCost = (int)Math.Min(1000000L, 8L + 6L * rank + 2L * rank * rank);
        crystalCost = (upgrade == Upgrade.IonTurret ? 1 : 2) + level / 2;
    }

    private int UpgradeLevel(Upgrade upgrade) => upgrade == Upgrade.IonTurret ? turretCount + turretMastery + turretUpgrades :
        upgrade == Upgrade.CoreShield ? shieldLevels + shieldMastery : upgrade == Upgrade.SalvageRig ? salvageLevels + salvageMastery :
        upgrade == Upgrade.PlasmaRifle ? rifleLevels : upgrade == Upgrade.OrbitDrones ? droneLevels : regenerationLevels;
    private int UpgradeMaximum(Upgrade upgrade) => IsLessonExpedition && upgrade == Upgrade.IonTurret ? turretPads.Count : int.MaxValue;
    private int NextTower => turretCount < turretPads.Count ? turretCount : turretUpgrades % turretPads.Count;
    private int HardwareCount(Upgrade upgrade) => upgrade == Upgrade.IonTurret ? turretCount : upgrade == Upgrade.CoreShield ? shieldLevels : salvageLevels;
    private static int HardwareSlots(Upgrade upgrade) => upgrade == Upgrade.IonTurret ? 4 : 2;
    private static string UpgradeName(Upgrade upgrade) => upgrade == Upgrade.IonTurret ? "Tower" : upgrade == Upgrade.CoreShield ? "Shield" :
        upgrade == Upgrade.SalvageRig ? "Collector" : upgrade == Upgrade.PlasmaRifle ? "Blaster" : upgrade == Upgrade.OrbitDrones ? "Drones" : "Repair";
    private static Color UpgradeColor(Upgrade upgrade) => upgrade == Upgrade.IonTurret || upgrade == Upgrade.PlasmaRifle ? Cyan :
        upgrade == Upgrade.CoreShield || upgrade == Upgrade.Regeneration ? Mint : Gold;

    private string UpgradeBenefit(Upgrade upgrade, bool next)
    {
        int level = UpgradeLevel(upgrade) + (next ? 1 : 0);
        if (upgrade == Upgrade.IonTurret)
        {
            if (!next) return turretCount + (turretCount == 1 ? " Tower built" : " Towers built");
            return turretCount < turretPads.Count ? "Build Tower " + (NextTower + 1)
                : IsLessonExpedition ? "All Towers built" : "Upgrade Tower " + (NextTower + 1) + " · +2 shot power";
        }
        if (upgrade == Upgrade.CoreShield) return ShieldCapacityForRank(level) + " Shield each wave";
        if (upgrade == Upgrade.PlasmaRifle) return Mathf.Min(5, 1 + rifleLevels + (next ? 1 : 0)) + " shots per burst";
        if (upgrade == Upgrade.OrbitDrones) return Mathf.Min(8, level + 1) + " drones · " + (1 + level + astronautLevel / 5) + " shot power";
        if (upgrade == Upgrade.Regeneration) return "Repairs Health during raids · Level " + level;
        return "+" + level + " metal per enemy cache";
    }

    private Vector2 NextUpgradePosition(Upgrade upgrade)
    {
        if (upgrade == Upgrade.IonTurret) return turretPads[NextTower];
        int level = Mathf.Min(HardwareCount(upgrade), HardwareSlots(upgrade) - 1);
        return upgrade == Upgrade.CoreShield ? shieldPads[level] : salvagePads[level];
    }

    private void OpenNearbyUpgrade()
    {
        float bestDistance = 125;
        bool found = false;
        foreach (Upgrade upgrade in HardwareUpgrades)
        {
            if (!IsUpgradeAvailable(upgrade)) continue;
            for (int i = 0; i < HardwareSlots(upgrade); i++)
            {
                Vector2 at = upgrade == Upgrade.IonTurret ? turretPads[i] : upgrade == Upgrade.CoreShield ? shieldPads[i] : salvagePads[i];
                if (i > HardwareCount(upgrade)) continue;
                float distance = Vector2.Distance(pilotPosition, at);
                if (distance >= bestDistance) continue;
                bestDistance = distance; selectedUpgrade = upgrade; found = true;
            }
        }
        if (found) OpenEquipmentBay(selectedUpgrade);
        else { notice = "Tap Upgrades, a Tower sign or a construction pad."; noticeTimer = 3; }
    }

    private void DrawUpgradeArt(Upgrade upgrade, Vector2 position, float height, Color tint)
    {
        if (upgrade >= Upgrade.PlasmaRifle)
        {
            string symbol = upgrade == Upgrade.PlasmaRifle ? ">>" : upgrade == Upgrade.OrbitDrones ? "*" : "+";
            DrawPixelEllipse(position, height * .42f, height * .42f, new Color(tint.r * .1f, tint.g * .2f, tint.b * .3f, tint.a));
            TextCentered(symbol, position.x - height / 2, position.y - height / 2, height, height,
                new GUIStyle(hugeStyle) { fontSize = Mathf.RoundToInt(height * .6f), normal = { textColor = UpgradeColor(upgrade) } });
            return;
        }
        Texture2D texture = upgrade == Upgrade.IonTurret ? turretTexture : upgrade == Upgrade.CoreShield ? shieldTexture : salvageRigTexture;
        Rect uv = upgrade == Upgrade.IonTurret ? turretUv : upgrade == Upgrade.CoreShield ? shieldUv : salvageRigUv;
        DrawTrimmedSprite(texture, uv, position, height, tint);
    }

    private void DrawShipEquipment()
    {
        if (ShieldEnabled && shieldLevels > 0)
        {
            Color shieldColor = new Color(.3f, .9f, 1f, shieldHp > 0 ? .55f : .08f);
            for (int i = 0; i < 48; i++)
            {
                float a = i * Mathf.PI * 2 / 48;
                Vector2 point = corePosition + new Vector2(Mathf.Cos(a) * 564, Mathf.Sin(a) * 508);
                Fill(Mathf.Round(point.x), Mathf.Round(point.y), 7, 4, shieldColor);
            }
        }
        foreach (Upgrade upgrade in HardwareUpgrades)
        {
            if (!IsUpgradeAvailable(upgrade)) continue;
            int level = HardwareCount(upgrade), maximum = HardwareSlots(upgrade);
            for (int i = 0; i < maximum; i++)
            {
                Vector2 position = upgrade == Upgrade.IonTurret ? turretPads[i] : upgrade == Upgrade.CoreShield ? shieldPads[i] : salvagePads[i];
                bool installed = i < level;
                if (installed)
                {
                    DrawPixelEllipse(position + new Vector2(0, 33), 37, 10, new Color(.01f, .02f, .04f, .7f));
                    if (upgrade == Upgrade.IonTurret) DrawCombatTurret(i, position, Color.white);
                    else DrawUpgradeArt(upgrade, position + new Vector2(0, -12), 104, Color.white);
                    Fill(position.x - 28, position.y + 39, 56, 3, UpgradeColor(upgrade));
                }
                else if (phase == Phase.Day && i == level)
                {
                    Color color = UpgradeColor(upgrade);
                    DrawTrimmedSprite(turretMountTexture, turretMountUv, position + new Vector2(0, 8), 70, new Color(.7f, .82f, .94f));
                    PixelSurface(new Rect(position.x - 13, position.y - 9, 26, 26), Ink, 4);
                    PixelSurface(new Rect(position.x - 10, position.y - 6, 20, 20), UiBlue, 2);
                    Fill(position.x - 7, position.y + 2, 14, 4, Color.white);
                    Fill(position.x - 2, position.y - 3, 4, 14, Color.white);
                }
            }
        }
        if (phase == Phase.UpgradeReveal)
        {
            float pulse = 50 + Mathf.Sin(installationAge * 4) * 5;
            DrawPixelEllipse(installationPosition + new Vector2(0, 40), pulse, 10, new Color(.5f, 1f, .75f, .25f));
            TextCentered("NEW · " + UpgradeName(selectedUpgrade), installationPosition.x - 130, installationPosition.y - 95, 260, 26,
                new GUIStyle(labelStyle) { alignment = TextAnchor.MiddleCenter, normal = { textColor = Mint } });
        }
    }

    private void DrawEngineeringBay()
    {
        Fill(0, 0, 1280, 800, Hex("eaf0f4"));
        if (MenuButton("Back", new Rect(24, 20, 126, 58), Ember)) buildPanelOpen = false;
        Fill(174, 24, 5, 48, Ember);
        UiText("Build & upgrade", new Rect(194, 13, 500, 40), 32, true);
        UiText("Solve a maths puzzle to build or upgrade.", new Rect(196, 57, 520, 30), 20, false, UiMuted);
        DrawClearMaterial(MaterialKind.Alloy, alloy, new Rect(720, 18, 240, 60));
        DrawClearMaterial(MaterialKind.Crystal, crystal, new Rect(976, 18, 280, 60));
        UiText(IsLessonExpedition ? StarfallCurriculum.Names[expeditionLesson] + " · Wave " + night + " of " + LessonNightCount : "Infinite",
            new Rect(32, 120, 1100, 56), 23, true, UiBlue);
        for (int i = 0; i < AvailableUpgrades.Length; i++)
        {
            Upgrade kind = AvailableUpgrades[i];
            bool maxed = UpgradeLevel(kind) >= UpgradeMaximum(kind);
            Rect card = new Rect(32 + i % 2 * 572, 196 + i / 2 * 184, 550, 170); UiCard(card, UpgradeColor(kind));
            DrawMenuEquipmentArt(kind, new Vector2(card.x + 49, card.y + 52), 66);
            UiText(FriendlyUpgrade(kind) + (kind == Upgrade.IonTurret ? "" : " · Level " + UpgradeLevel(kind)), new Rect(card.x + 100, card.y + 8, 434, 35), 24, true);
            string benefit = UpgradeBenefit(kind, true);
            UiText(kind == Upgrade.IonTurret ? benefit : "Next: " + benefit, new Rect(card.x + 100, card.y + 44, 434, 59), 19, false, UiMuted);
            UpgradeCost(kind, out int metal, out int gems);
            UiText(maxed ? "" : metal + " metal + " + MenuCount(gems, "crystal"), new Rect(card.x + 18, card.y + 110, 278, 43), 21, true);
            bool locked = kind != Upgrade.IonTurret && turretCount == 0, buy = CanBuy(kind);
            if (MenuButton(maxed ? "Built" : locked ? "Tower first" : buy ? (kind == Upgrade.IonTurret && turretCount < turretPads.Count ? "Solve & build" : "Solve & upgrade") : "Need supplies", new Rect(card.x + 306, card.y + 109, 226, 48), UpgradeColor(kind), !maxed && !locked && !ListScrollBlocked, buy))
            {
                selectedUpgrade = kind;
                if (buy) StartUpgrade(kind); else { buildPanelOpen = false; OpenResourceHelp(kind); }
            }
        }
    }

    private void DrawUpgradeReveal()
    {
        OverlayShade(.78f); UiCard(new Rect(200, 100, 880, 618), Mint);
        UiText("Your " + FriendlyUpgrade(selectedUpgrade).ToLowerInvariant() + " is ready!", new Rect(232, 121, 816, 66), 35, true, UiBlue, TextAnchor.MiddleCenter);
        DrawMenuEquipmentArt(selectedUpgrade, new Vector2(640, 282), 160);
        UiText("Your maths powered this upgrade.", new Rect(232, 385, 816, 40), 27, true, UiInk, TextAnchor.MiddleCenter);
        UiText(installationAfter, new Rect(265, 436, 750, 64), 25, false, UiMuted, TextAnchor.MiddleCenter);
        if (MenuButton("Back to my spaceship", new Rect(300, 604, 680, 76), Cyan, true, true)) phase = Phase.Day;
    }

    private void DrawWaveRewards()
    {
        OverlayShade(.8f); UiCard(new Rect(200, 100, 880, 620), Mint);
        UiText("You kept the spaceship safe!", new Rect(232, 122, 816, 66), 36, true, UiInk, TextAnchor.MiddleCenter);
        UiText("Wave " + night + " complete · Your tools and learning are kept.", new Rect(232, 200, 816, 48), 24, false, UiMuted, TextAnchor.MiddleCenter);
        for (int i = 0; i < 2; i++)
        {
            Rect box = new Rect(250 + i * 402, 288, 378, 180); UiRound(box, i == 0 ? Hex("e5f3fc") : Hex("fff0d4"));
            DrawPickup((MaterialKind)i, new Vector2(box.x + 68, box.y + 86), 86, Color.white);
            UiText(i == 0 ? "+" + dawnAlloyReward : "1–2", new Rect(box.x + 132, box.y + 35, 224, 56), i == 0 ? 42 : 38, true, UiBlue);
            UiText(i == 0 ? "Metal" : "Crystals per solve", new Rect(box.x + 132, box.y + 102, 224, 44), 22, true);
        }
        UiText((dawnCleanDefense ? "Clean defense! " : "") + "Solve questions for crystals. Health +" + Mathf.Min(10, coreMaxHp - coreHp) + (ShieldEnabled ? ". Shield recharges before the next wave." : "."), new Rect(250, 500, 780, 65), 23, false, UiMuted, TextAnchor.MiddleCenter);
        if (MenuButton(IsLessonExpedition ? (night == LessonNightCount ? "Collect & finish mission" : "Collect & start the next wave") : "Collect & keep exploring", new Rect(300, 610, 680, 76), Cyan, true, true)) ClaimWaveRewards();
    }

    private void ClaimWaveRewards()
    {
        if (phase != Phase.Dawn || !dawnRewardsPending) return;
        dawnRewardsPending = false;
        alloy += dawnAlloyReward;
        crystal += dawnCrystalReward;
        rewardHudFlash = 3;
        int repaired = Mathf.Min(10, coreMaxHp - coreHp);
        if (IsLessonExpedition && night == LessonNightCount)
        {
            coreHp += repaired;
            phase = Phase.Victory;
        }
        else
        {
            BeginNextDay();
            notice = IsLessonExpedition ? "Wave " + night + " supplies delivered. Build or upgrade before the raid."
                : "Health +" + repaired + ". Raid supplies collected.";
            noticeTimer = 5;
        }
        SaveExpedition();
    }

    private void DrawRewardHudPulse()
    {
        if (rewardHudFlash <= 0) return;
        Color color = new Color(1, .8f, .35f, .35f + .3f * Mathf.Sin(corePulse * 8));
        float left = GameHudX(993);
        Fill(left, 18, 263, 3, color); Fill(left, 75, 263, 3, color);
    }
}
