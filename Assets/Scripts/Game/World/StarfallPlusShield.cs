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

    private void DrawHealthAndShield(Rect bounds, bool light, int segments)
    {
        Color ink = light ? HudInk : HudWhite;
        Color health = coreHp < coreMaxHp * .35f ? Hex("ff654c") : light ? Hex("008674") : Hex("46ecc1");
        float y = bounds.center.y - (ShieldEnabled ? 9 : 0);
        UiText("CORE", new Rect(bounds.x, y - 25, 82, 28), 20, true, ink);
        UiText(coreHp + " / " + coreMaxHp, new Rect(bounds.x + 82, y - 25, bounds.width - 82, 28),
            20, true, ink, TextAnchor.MiddleRight);
        Rect bar = new Rect(bounds.x, y + 9, bounds.width, 12);
        Fill(bar.x, bar.y, bar.width, bar.height, light ? Hex("bfd2df") : Hex("34485d"));
        float progress = Mathf.Clamp01(coreHp / (float)Mathf.Max(1, coreMaxHp));
        if (progress > 0) Fill(bar.x, bar.y, bar.width * progress, bar.height, health);
        for (int i = 1; i < segments; i++)
            Fill(bar.x + Mathf.Round(bar.width * i / segments) - 1, bar.y, 3, bar.height, light ? HudPaper : HudInk);
        if (!ShieldEnabled) return;
        UiText("SHIELD  " + shieldHp + "/" + ShieldCapacity, new Rect(bounds.x, y + 21, 154, 22), 15, true, ink);
        float width = bounds.width - 154;
        Fill(bounds.x + 154, y + 29, width, 6, Hex("354d69"));
        if (ShieldCapacity > 0 && shieldHp > 0)
            Fill(bounds.x + 154, y + 29, width * Mathf.Clamp01((float)shieldHp / ShieldCapacity), 6, Hex("4ebcde"));
    }
}
