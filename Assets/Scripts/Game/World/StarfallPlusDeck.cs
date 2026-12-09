using UnityEngine;

public sealed partial class StarfallPlusGame
{
    // The source ship art now has a transparent 240 px border and four extended bridge ends.
    // Render, collision, equipment, gates and the navigator share this transform.
    private const float DeckScale = 3.5f;
    private const float DeckArtPixelsPerDesignUnit = 1585f / 1280f;
    private const float DeckArtMargin = 240f;
    private static Vector2 DeckPoint(float x, float y) => new Vector2(640 + (x - 640) * DeckScale, 360 + (y - 360) * DeckScale);
    private static Vector2 DeckLocal(Vector2 position) => new Vector2(640, 360) + (position - new Vector2(640, 360)) / DeckScale;
    private static Rect DeckRect
    {
        get
        {
            float margin = DeckArtMargin / DeckArtPixelsPerDesignUnit * DeckScale;
            float width = 2065 / DeckArtPixelsPerDesignUnit * DeckScale;
            float height = 1472 / DeckArtPixelsPerDesignUnit * DeckScale;
            return new Rect(640 - 640 * DeckScale - margin, 360 - 360 * DeckScale - margin, width, height);
        }
    }
    private Vector2 worldCamera;
    private static readonly Rect[] DeckPassages = {
        new Rect(-118, 315, 424, 82), new Rect(976, 315, 418, 82),
        new Rect(602, -118, 77, 276), new Rect(602, 602, 77, 320)
    };
    private static readonly Vector2[] CrystalBeds = {
        new Vector2(350, 174), new Vector2(930, 174), new Vector2(350, 575), new Vector2(930, 575)
    };

    private bool OnDeckFloor(Vector2 world)
    {
        Vector2 p = DeckLocal(world);
        bool floor = new Rect(298, 147, 688, 466).Contains(p)
            && p.x + p.y >= 477 && p.x - p.y <= 807 && p.x + p.y <= 1567 && p.y - p.x <= 283;
        foreach (Rect passage in DeckPassages) floor |= passage.Contains(p);
        if (!floor || (p - new Vector2(640, 360)).sqrMagnitude < 100 * 100) return false;
        foreach (Vector2 bed in CrystalBeds) if ((p - bed).sqrMagnitude < 53 * 53) return false;
        return true;
    }

    private bool CanStandOnDeck(Vector2 position)
    {
        Vector2 feet = position + new Vector2(0, 30);
        return OnDeckFloor(feet + new Vector2(-10, 0)) && OnDeckFloor(feet + new Vector2(10, 0))
            && OnDeckFloor(feet + new Vector2(0, -7)) && OnDeckFloor(feet + new Vector2(0, 7));
    }

    private void MoveOnDeck(Vector2 delta)
    {
        // Sweep boost as well as walking; neither can tunnel through rails or the reactor.
        int steps = Mathf.Max(1, Mathf.CeilToInt(delta.magnitude / 7));
        Vector2 step = delta / steps;
        for (int i = 0; i < steps; i++)
        {
            Vector2 next = pilotPosition + step;
            if (CanStandOnDeck(next)) { pilotPosition = next; continue; }
            next = pilotPosition + new Vector2(step.x, 0);
            if (CanStandOnDeck(next)) pilotPosition = next;
            next = pilotPosition + new Vector2(0, step.y);
            if (CanStandOnDeck(next)) pilotPosition = next;
        }
    }

    private Vector2 NearestDeckPosition(Vector2 position)
    {
        if (float.IsNaN(position.x) || float.IsNaN(position.y) || float.IsInfinity(position.x) || float.IsInfinity(position.y)) return DeckPoint(640, 537) - new Vector2(0, 30);
        if (CanStandOnDeck(position)) return position;
        Vector2 closest = DeckPoint(640, 537) - new Vector2(0, 30); float distance = float.MaxValue;
        // Used only for old saves and sparse capacitor drops, never per enemy per frame.
        for (int y = 28; y < 776; y += 16)
            for (int x = 34; x < 1250; x += 16)
            {
                Vector2 candidate = DeckPoint(x, y) - new Vector2(0, 30);
                float sqr = (candidate - position).sqrMagnitude;
                if (sqr < distance && CanStandOnDeck(candidate)) { distance = sqr; closest = candidate; }
            }
        return closest;
    }

    private void DrawDeckWayfinding()
    {
        // Floor color strips identify quarters; labels live on readable screen-space cards.
        Color[] colors = { Cyan, Gold, Hex("bca4f2"), Mint };
        Vector2[] at = { DeckPoint(445, 270), DeckPoint(835, 270), DeckPoint(445, 485), DeckPoint(835, 485) };
        for (int i = 0; i < at.Length; i++) Fill(at[i].x - 70, at[i].y, 140, 6, new Color(colors[i].r, colors[i].g, colors[i].b, .6f));
    }

}
