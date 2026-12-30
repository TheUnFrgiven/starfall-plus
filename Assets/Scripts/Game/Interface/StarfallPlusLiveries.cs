using UnityEngine;

public sealed partial class StarfallPlusGame
{
    private int cachedTower = -1;

    private void EquipLivery(int index)
    {
        bool tower = collectionTab == 2;
        if (!StarfallCosmetics.Equip(pilotJournal, learningProfile, tower, index)) return;
        ApplyLivery(); SavePilotJournal(); SaveLearningProfile();
        PlayRelaySound(2);
        Announce(tower ? "TOWER COLOR" : "SUIT COLOR", LiveryNames[index] + " equipped.", LiveryEnergy(index));
    }

    private Texture2D ColorVariant(Texture2D source, int index, bool tower)
    {
        Color32[] pixels = source.GetPixels32();
        Color paint = LiveryArmor(index);
        for (int i = 0; i < pixels.Length; i++)
        {
            Color c = pixels[i];
            if (tower && index != 0 && c.a > .05f && c.maxColorComponent > .15f &&
                (c.b > c.r * 1.14f || c.r > c.b * 1.25f))
            {
                Color shaded = Color.Lerp(paint * c.maxColorComponent, Color.white, Mathf.Max(0, c.grayscale - .65f));
                shaded.a = c.a; pixels[i] = shaded;
            }
            else pixels[i] = LiveryPixel(c, source == pilotTexture, index);
        }
        var variant = new Texture2D(source.width, source.height, TextureFormat.RGBA32, false)
            { filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Clamp, name = source.name + " livery" };
        variant.SetPixels32(pixels); variant.Apply(false, true);
        return variant;
    }

    private void ApplyLivery()
    {
        if (cachedLivery == learningProfile.Accent && cachedTower == pilotJournal.TowerColor) return;
        foreach (Texture2D old in liveryTextures.Values) Destroy(old);
        liveryTextures.Clear(); cachedLivery = learningProfile.Accent; cachedTower = pilotJournal.TowerColor;
        foreach (Texture2D source in new[] { pilotTexture, carbineTexture, turretHeadTexture, turretMountTexture, turretTexture, shieldTexture, droneArt, botArt })
        {
            if (source == null || !source.isReadable || liveryTextures.ContainsKey(source)) continue;
            bool tower = source == turretTexture || source == turretHeadTexture || source == turretMountTexture;
            int color = tower ? cachedTower : cachedLivery;
            if (color != 0) liveryTextures.Add(source, ColorVariant(source, color, tower));
        }
    }

    private void DrawTowerSample(int index, Vector2 center)
    {
        if (!menuPortraits.TryGetValue(100 + index, out Texture2D preview))
        {
            preview = ColorVariant(turretTexture, index, true);
            menuPortraits.Add(100 + index, preview);
        }
        DrawTrimmedSprite(preview, turretUv, center, 92, Color.white);
    }
}
