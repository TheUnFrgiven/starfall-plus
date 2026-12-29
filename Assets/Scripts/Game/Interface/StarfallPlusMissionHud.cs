using UnityEngine;

public sealed partial class StarfallPlusGame
{
    private enum HudLayout { Orbit, Daybreak, Compact, Eclipse }
    [SerializeField] private HudLayout hudLayout = HudLayout.Compact;
    private static readonly Color HudInk = Hex("101d33"), HudWhite = Hex("f3f8ff"), HudPaper = Hex("eff6fc"),
        HudAmber = Hex("ff913b"), HudMuted = Hex("b7cde3"), HudShadow = Hex("07101e");
    private bool LightHud => hudLayout == HudLayout.Daybreak;
    // Keep incoming meteor counts outside temporary notices and combat controls.
    private float IndicatorTop => (noticeTimer > 0 || expeditionNoticeTime > 0 || learningProfile.GuideVersion < 1) ? 212 : 119;
    private Rect HudCrystalBounds => new Rect(GameHudWidth - 196, 14, 176, 66);

    private void DrawMissionHud()
    {
        float w = GameHudWidth, mid = Mathf.Round(w / 2);
        Rect metal = new Rect(w - 379, 14, 176, 66);
        Rect gems = HudCrystalBounds;
        switch (hudLayout)
        {
            case HudLayout.Daybreak:
                // The raised centre tab sits in the white instrument rail.
                Fill(0, 0, w, 90, HudShadow);
                Fill(0, 0, w, 86, Hex("95adbf"));
                Fill(0, 0, w, 81, HudPaper);
                Fill(0, 0, w, 4, HudAmber);
                HudPanel(new Rect(mid - 124, -13, 248, 103), false);
                NightReadout(new Rect(mid - 102, 10, 204, 66), true);
                DrawHealthAndShield(new Rect(177, 8, 298, 70), true, 1);
                Fill(w - 201, 22, 2, 44, Hex("bfcedc"));
                break;
            case HudLayout.Compact:
                // Two corner instruments keep the centre of the deck open.
                HudPanel(new Rect(12, 10, 481, 70), false);
                DrawHealthAndShield(new Rect(166, 12, 302, 66), false, 1);
                HudPanel(new Rect(w - 598, 10, 586, 70), false);
                NightReadout(new Rect(w - 580, 12, 190, 66), false);
                Fill(w - 389, 26, 2, 38, Hex("405572"));
                break;
            case HudLayout.Eclipse:
                // A purple arcade cabinet with a suspended orange night marker.
                Fill(0, 0, w, 85, HudShadow);
                Fill(0, 0, w, 81, Hex("71649b"));
                Fill(0, 0, w, 77, Hex("221c3c"));
                Fill(0, 4, w, 3, Hex("443462"));
                for (int side = -1; side <= 1; side += 2)
                {
                    for (int j = 0; j < 3; j++)
                        Fill(mid + side * (133 + j * 10) - 3, 33, 6, 14, j == 0 ? HudAmber : Hex("736597"));
                    PixelSpark(new Vector2(mid + side * 111, 21), 9, Hex("ffdeb8"));
                }
                PixelSurface(new Rect(mid - 99, -14, 198, 111), HudShadow, 14);
                PixelSurface(new Rect(mid - 95, -14, 190, 106), HudAmber, 12);
                UiText("NIGHT " + night, new Rect(mid - 94, 10, 188, 43), 29, true, HudInk, TextAnchor.MiddleCenter);
                if (IsLessonExpedition) NightSteps(mid - 66, 63, 132, HudInk, Hex("c86020"));
                DrawHealthAndShield(new Rect(174, 7, 292, 68), false, 10);
                break;
            default:
                HudPanel(new Rect(154, 12, 219, 66), false);
                NightReadout(new Rect(160, 12, 207, 66), false);
                HudPanel(new Rect(mid - 198, 12, 396, 66), false);
                DrawPixelIcon(6, new Vector2(mid - 186, 23), 5, Hex("3797ad"));
                DrawHealthAndShield(new Rect(mid - 127, 12, 301, 66), false, 10);
                HudPanel(new Rect(w - 397, 12, 377, 66), false);
                Fill(w - 202, 25, 2, 40, Hex("395674"));
                break;
        }
        HudMaterial(MaterialKind.Alloy, alloy, metal, LightHud);
        HudMaterial(MaterialKind.Crystal, crystal, gems, LightHud);
        if (DeckButton("Pause", MenuAction, -1)) pauseOpen = true;
    }

    private void NightReadout(Rect r, bool steps)
    {
        float x = r.x + 29, y = r.center.y;
        // Crescent and two stars on the same pixel grid as the ship.
        PixelSurface(new Rect(x - 15, y - 16, 31, 32), Hex("ffbd64"), 10);
        PixelSurface(new Rect(x - 5, y - 19, 26, 26), HudInk, 9);
        PixelSpark(new Vector2(x + 12, y - 9), 10, HudWhite);
        PixelSpark(new Vector2(x + 23, y + 1), 5, HudAmber);
        string label = "NIGHT " + night;
        if (!steps && IsLessonExpedition) label += " / " + LessonNightCount;
        UiText(label, new Rect(r.x + 64, r.y + (steps ? -7 : 0), r.width - 66, r.height),
            steps ? 25 : 21, true, HudWhite);
        if (steps && IsLessonExpedition) NightSteps(r.x + 65, r.y + 48, 113, HudAmber, Hex("455e7b"));
    }

    private void NightSteps(float x, float y, float width, Color active, Color pending)
    {
        float step = Mathf.Floor(width / LessonNightCount);
        for (int i = 0; i < LessonNightCount; i++)
            Fill(x + step * i, y, step - 4, 7, i < night ? active : pending);
    }

    private void HudPanel(Rect r, bool light)
    {
        PixelSurface(new Rect(r.x, r.y + 4, r.width, r.height), HudShadow, 10);
        PixelSurface(r, HudShadow, 10);
        PixelSurface(new Rect(r.x + 2, r.y + 2, r.width - 4, r.height - 4), light ? Hex("a2b9cd") : Hex("476380"), 8);
        PixelSurface(new Rect(r.x + 4, r.y + 4, r.width - 8, r.height - 8), light ? HudPaper : HudInk, 6);
    }

    private void DrawClearMaterial(MaterialKind kind, int amount, Rect rect)
    {
        HudPanel(rect, false);
        HudMaterial(kind, amount, rect, false);
    }

    private void HudMaterial(MaterialKind kind, int amount, Rect rect, bool light)
    {
        DrawPickup(kind, new Vector2(rect.x + 29, rect.center.y), 34, Color.white);
        float x = rect.x + 60;
        UiText(kind == MaterialKind.Alloy ? "METAL" : "CRYSTALS", new Rect(x, rect.y + 6, rect.width - 64, 21),
            15, true, light ? Hex("425972") : HudMuted);
        string number = amount.ToString();
        UiText(number, new Rect(x, rect.y + 24, rect.width - 64, 36), number.Length > 7 ? 17 : 25, true, light ? HudInk : HudWhite);
    }

    private bool DeckButton(string label, Rect r, int glyph, bool primary = false)
    {
        bool hover = GUI.enabled && r.Contains(Event.current.mousePosition);
        bool pressed = hover && Input.GetMouseButton(0);
        bool light = LightHud && !primary;
        Color ink = primary || light ? HudInk : HudWhite;
        Rect face = r;
        if (pressed) face.y += 3;
        if (hudLayout != HudLayout.Compact || glyph >= 0 || hover) HudPanel(face, light);
        else Fill(face.xMax + 2, face.y + 10, 2, face.height - 20, Hex("405572"));
        if (hudLayout == HudLayout.Eclipse && !primary && !hover)
        {
            PixelSurface(new Rect(face.x + 2, face.y + 2, face.width - 4, face.height - 4), Hex("74659b"), 8);
            PixelSurface(new Rect(face.x + 4, face.y + 4, face.width - 8, face.height - 8), Hex("221c3c"), 6);
        }
        if (primary || hover)
        {
            Color fill = primary ? hover ? Hex("ffac56") : HudAmber : light ? Color.white : Hex("284664");
            PixelSurface(new Rect(face.x + 3, face.y + 3, face.width - 6, face.height - 6), fill, 7);
            Fill(face.x + 10, face.y + 4, face.width - 20, 3, primary ? Hex("ffd396") : Hex("96c6e7"));
            Fill(face.x + 9, face.yMax - 8, face.width - 18, 5, primary ? Hex("d86223") : Hex("6694b7"));
        }
        GUIStyle style = UiStyle(glyph < 0 ? 19 : 23, ink, true, TextAnchor.MiddleLeft);
        style.wordWrap = false;
        GUIContent text = new GUIContent(label);
        while (style.fontSize > 16 && style.CalcSize(text).x > face.width - 70) style.fontSize--;
        float iconWidth = glyph < 0 ? 29 : 46;
        float start = face.center.x - (style.CalcSize(text).x + iconWidth) * .5f;
        float y = face.center.y;
        if (glyph < 0)
        {
            Fill(start, y - 10, 6, 20, ink);
            Fill(start + 10, y - 10, 6, 20, ink);
        }
        else DrawPixelIcon(glyph, new Vector2(start, y - 16), 4, primary ? HudInk : Hex("519abd"));
        GUI.Label(new Rect(start + iconWidth, face.y, face.width - iconWidth, face.height), text, style);
        if (!GUI.Button(r, GUIContent.none, GUIStyle.none)) return false;
        PlayRelaySound(4, .55f);
        menuClearFocus = true;
        return true;
    }
}
