using System.Collections.Generic;
using UnityEngine;

public sealed partial class StarfallPlusGame
{
    private Font academyBodyFont;
    private static string MenuCount(int count, string singular, string plural = null) => count + " " + (count == 1 ? singular : plural ?? singular + "s");
    private bool menuNameEditing, menuClearFocus, menuNavPending;
    private float menuSavedUntil;
    private readonly Dictionary<int, float> menuHover = new Dictionary<int, float>();
    private readonly Dictionary<int, Texture2D> menuPortraits = new Dictionary<int, Texture2D>();
    private void MenuIcon(int glyph, Vector2 at, float scale, Color color)
        => DrawClearIcon(glyph, at, scale, color);

    private bool BrightMenu => menuOpen && phase != Phase.Quiz;
    private static readonly Color MenuInk = Hex("243859");
    private static readonly Color MenuMuted = Hex("536988");
    private Color MenuColor(Color color)
    {
        if (!BrightMenu || color == MenuInk || color == MenuMuted) return color;
        float saturation = Mathf.Max(color.r, Mathf.Max(color.g, color.b)) - Mathf.Min(color.r, Mathf.Min(color.g, color.b));
        Color result = saturation < .22f ? (color.grayscale > .75f ? MenuInk : MenuMuted)
            : Color.Lerp(color, Hex("18335b"), .56f);
        result.a = color.a; return result;
    }
    private GUIStyle DisplayStyle(GUIStyle source)
    {
        if (!BrightMenu) return source;
        GUIStyle style = new GUIStyle(source); style.normal.textColor = MenuColor(source.normal.textColor); return style;
    }
    private GUIStyle MenuType(int size, Color color, bool bold = false, TextAnchor alignment = TextAnchor.MiddleLeft)
        => new GUIStyle(GUI.skin.label) { font = bold ? academyFont : academyBodyFont, fontSize = size,
            fontStyle = FontStyle.Normal, alignment = alignment, wordWrap = true, padding = new RectOffset(), normal = { textColor = MenuColor(color) } };

    private void MenuText(string text, Rect rect, int size, Color color, bool bold = false, bool singleLine = false)
    {
        GUIStyle style = MenuType(Mathf.Max(17, size), color, bold);
        style.wordWrap = !singleLine;
        int minimum = 17;
        while (style.fontSize > minimum && (singleLine ? style.CalcSize(new GUIContent(text)).x > rect.width : style.CalcHeight(new GUIContent(text), rect.width) > rect.height)) style.fontSize--;
        GUI.Label(rect, text, style);
    }

    private void MenuCard(Rect rect, Color accent, bool selected = false) => UiCard(rect, accent, selected);

    private float MenuHoverAmount(Rect rect, bool hover)
    {
        int id = Mathf.RoundToInt(rect.x) * 92821 ^ Mathf.RoundToInt(rect.y) * 68917 ^ Mathf.RoundToInt(rect.width);
        menuHover.TryGetValue(id, out float amount);
        if (Event.current.type == EventType.Repaint)
        {
            amount = reducedMotion ? (hover ? 1 : 0) : Mathf.MoveTowards(amount, hover ? 1 : 0, Time.unscaledDeltaTime * 10);
            menuHover[id] = amount;
        }
        return amount;
    }

    private bool MenuButton(string label, Rect rect, Color accent, bool enabled = true, bool selected = false, bool prominent = false)
    {
        if (rect.height < 48) { rect.y -= (48 - rect.height) * .5f; rect.height = 48; }
        bool available = enabled && GUI.enabled;
        bool hover = available && rect.Contains(Event.current.mousePosition);
        bool pressed = hover && Input.GetMouseButton(0);
        bool gameStyle = !menuOpen && phase != Phase.Quiz;
        if (accent.maxColorComponent < .65f) accent = UiBlue;
        Color face = prominent ? UiBlue : !available ? gameStyle ? Hex("435365") : Hex("e6ebf2") : gameStyle ? (hover ? Hex("205f89") : Hex("174b70"))
            : selected ? UiBlue : Color.Lerp(accent, Color.white, hover ? .78f : .94f);
        Color text = prominent ? Color.white : !available ? gameStyle ? Hex("9aabb9") : Hex("66758a") : gameStyle ? Hex("ffad63") : selected ? Color.white : UiInk;
        Rect drawn = new Rect(rect.x, rect.y + (pressed ? 1 : 0), rect.width, rect.height);
        PixelSurface(new Rect(drawn.x, drawn.y + 2, drawn.width, drawn.height), gameStyle ? Hex("071525") : Hex("c7d5e2"), 6);
        PixelSurface(drawn, prominent ? Hex("205d96") : gameStyle ? Hex("347da6") : selected && available ? Hex("205d96") : available ? Hex("829cb5") : UiLine, 6);
        PixelSurface(new Rect(drawn.x + 2, drawn.y + 2, drawn.width - 4, drawn.height - 4), face, 4);
        GUIStyle type = UiStyle(rect.height >= 64 ? 23 : 19, text, true, TextAnchor.MiddleCenter);
        while (type.fontSize > 17 && type.CalcSize(new GUIContent(label)).x > rect.width - 24) type.fontSize--;
        GUI.Label(new Rect(drawn.x + 10, drawn.y + 2, drawn.width - 20, drawn.height - 4), label, type);
        bool previous = GUI.enabled; GUI.enabled = available;
        bool clicked = GUI.Button(rect, GUIContent.none, GUIStyle.none); GUI.enabled = previous;
        if (clicked) { PlayRelaySound(4, .55f); menuClearFocus = true; }
        return clicked;
    }

    private bool MenuLink(string label, Rect rect, bool focused = false, TextAnchor anchor = TextAnchor.MiddleLeft)
    {
        bool hover = GUI.enabled && rect.Contains(Event.current.mousePosition);
        if (hover || focused) PixelSurface(rect, Hex("e2edf5"), 4);
        if (focused) Fill(rect.x, rect.y + 20, 3, rect.height - 40, UiBlue);
        UiText(label, new Rect(rect.x + 16, rect.y, rect.width - 32, rect.height), 23, false, UiBlue, anchor);
        bool clicked = GUI.Button(rect, GUIContent.none, GUIStyle.none);
        if (clicked) { PlayRelaySound(4, .55f); menuClearFocus = true; }
        return clicked;
    }

    private bool MenuTab(string label, Rect rect, bool selected, bool enabled = true)
        => MenuButton(label, rect, selected ? LearnerAccent : Hex("3d566e"), enabled, selected);

    private void MenuPill(string label, Rect rect, Color color)
    {
        PixelSurface(rect, PixelEdge, 4);
        PixelSurface(new Rect(rect.x + 2, rect.y + 2, rect.width - 4, rect.height - 4), Color.Lerp(color, Color.white, .83f), 2);
        UiText(label, new Rect(rect.x + 10, rect.y, rect.width - 20, rect.height), 17, true, Color.Lerp(color, UiInk, .65f));
    }

    private void DrawMenuPlanet(Vector2 center, int lesson, float radius, bool current, bool complete)
    {
        DrawPixelEllipse(center + new Vector2(0, 3), radius + 4, radius + 4, Hex("bfd5e4"));
        DrawPixelEllipse(center, radius + 4, radius + 4, current ? PixelEdge : Hex("9ab6cc"));
        DrawPixelEllipse(center, radius + 1, radius + 1, Hex("e6f3f8"));
        DrawElementSprite(new[] { 1, 2, 3, 0, 1, 2 }[lesson % 6], center, radius * 1.8f, -12);
        if (current || complete)
        {
            Color ring = complete ? Mint : Gold;
            for (int i = 0; i < 20; i++)
            {
                float angle = i * Mathf.PI * 2 / 20;
                Vector2 at = center + new Vector2(Mathf.Cos(angle), Mathf.Sin(angle)) * (radius + 6);
                Fill(at.x - 1, at.y - 1, 2, 2, ring);
            }
        }
    }

    private void DrawLiveryPortrait(int index, Vector2 center, float height)
    {
        if (pilotTexture == null) return;
        if (!menuPortraits.TryGetValue(index, out Texture2D portrait))
        {
            Rect uv = pilotFrames[0];
            int x = Mathf.RoundToInt(uv.x * pilotTexture.width), y = Mathf.RoundToInt(uv.y * pilotTexture.height);
            int width = Mathf.Min(pilotTexture.width - x, Mathf.RoundToInt(uv.width * pilotTexture.width));
            int h = Mathf.Min(pilotTexture.height - y, Mathf.RoundToInt(uv.height * pilotTexture.height));
            Color[] colors = pilotTexture.GetPixels(x, y, width, h);
            for (int i = 0; i < colors.Length; i++) colors[i] = LiveryPixel(colors[i], true, index);
            portrait = new Texture2D(width, h, TextureFormat.RGBA32, false) { filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Clamp };
            portrait.SetPixels(colors); portrait.Apply(false, true); menuPortraits.Add(index, portrait);
        }
        DrawTrimmedSprite(portrait, new Rect(0, 0, 1, 1), center, height, Color.white);
    }

    private Color LiveryPixel(Color c, bool pilot, int index)
    {
        if (c.a < .05f || index == 0) return c;
        bool armor = pilot && c.r > .35f && c.r > c.g * 1.28f && c.g > c.b * 1.12f;
        bool energy = c.g > .35f && c.b > .4f && c.r < c.g * .8f;
        if (!armor && !energy) return c;
        Color target = armor ? LiveryArmor(index) : LiveryEnergy(index);
        float light = Mathf.Max(c.r, c.g, c.b);
        Color result = Color.Lerp(target * light, Color.white, Mathf.Max(0, light - .82f) * 1.5f);
        result.a = c.a; return result;
    }
    private void DrawMenuEquipmentArt(Upgrade upgrade, Vector2 center, float height)
    {
        if (upgrade < Upgrade.PlasmaRifle) { DrawUpgradeArt(upgrade, center, height, Color.white); return; }
        if (upgrade == Upgrade.PlasmaRifle)
        {
            float ratio = carbineUv.height * carbineTexture.height / Mathf.Max(1, carbineUv.width * carbineTexture.width);
            DrawTrimmedSprite(carbineTexture, carbineUv, center, Mathf.Min(height * .3f, height * 1.15f * ratio), Color.white); return;
        }
        if (upgrade == Upgrade.OrbitDrones)
        {
            DrawTrimmedSprite(droneArt, droneArtUv, center + new Vector2(-height * .27f, height * .16f), height * .36f, Color.white);
            DrawTrimmedSprite(droneArt, droneArtUv, center + new Vector2(height * .27f, height * .16f), height * .36f, Color.white);
            DrawTrimmedSprite(droneArt, droneArtUv, center + new Vector2(0, -height * .1f), height * .63f, Color.white);
        }
        else DrawTrimmedSprite(repairArt, repairArtUv, center, height, Color.white);
    }

}
