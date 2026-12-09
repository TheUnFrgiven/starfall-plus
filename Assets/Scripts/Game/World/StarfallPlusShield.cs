using UnityEngine;

public sealed partial class StarfallPlusGame
{
    private int shieldHp, checkpointShieldHp;
    private static int ShieldCapacityForRank(int rank) => rank <= 0 ? 0 : 30 + rank * 20;
    private int ActiveShieldHp => ShieldEnabled ? shieldHp : 0;
    private int ShieldCapacity => ShieldCapacityForRank(shieldLevels + shieldMastery);

    private void ApplyShipDamage(int incoming)
    {
        int absorbed = Mathf.Min(ActiveShieldHp, incoming);
        shieldHp -= absorbed;
        int hullDamage = incoming - absorbed;
        if (absorbed > 0) SpawnBurst(corePosition, Cyan, 5);
        if (hullDamage <= 0) return;
        coreHp = Mathf.Max(0, coreHp - hullDamage);
        waveCoreHit = true; hurtFlash = .65f;
        SpawnBurst(corePosition, Ember, 4);
    }

    private void DrawHealthAndShield()
    {
        float healthY = ShieldEnabled ? 7 : 20;
        UiText("HULL  " + coreHp + "/" + coreMaxHp, GameHudRect(new Rect(350, healthY, 371, 29)), 20, true, Hex("edf5fa"));
        UiRound(GameHudRect(new Rect(350, healthY + 33, 370, 10)), Hex("263d50"), 4);
        if (coreHp > 0) UiRound(GameHudRect(new Rect(350, healthY + 33, Mathf.Max(6, 370 * coreHp / (float)coreMaxHp), 10)), coreHp < coreMaxHp * .35f ? Ember : Hex("39bba0"), 4);
        if (!ShieldEnabled) return;
        UiText("SHIELD  " + shieldHp + "/" + ShieldCapacity, GameHudRect(new Rect(350, 55, 371, 23)), 15, true, Hex("8fdff0"));
        UiRound(GameHudRect(new Rect(350, 80, 370, 5)), Hex("263d50"), 3);
        if (shieldHp > 0) UiRound(GameHudRect(new Rect(350, 80, Mathf.Max(5, 370 * shieldHp / (float)ShieldCapacity), 5)), Hex("4ebcde"), 3);
    }
}
