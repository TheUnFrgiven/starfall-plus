using UnityEngine;

public sealed partial class StarfallPlusGame
{
    private static readonly Color UiInk = Hex("20364a"), UiMuted = Hex("586b7a"), UiBlue = Hex("286b99");
    private static readonly Color UiPaper = Hex("f3f6f7"), UiLine = Hex("c5d0d7");
    private Rect MenuAction => new Rect(20, 15, 122, 60);
    // Leave room for the movement stick on touch devices.
    private float ActionRowLeft => Application.isMobilePlatform ? GameHudWidth - 814 : Mathf.Round((GameHudWidth - 794) * .5f);
    private Rect QuestionAction => new Rect(ActionRowLeft, 702, 276, 72);
    private Rect BuildAction => new Rect(ActionRowLeft + 288, 702, 248, 72);
    private Rect LaunchAction => new Rect(ActionRowLeft + 548, 702, 246, 72);
    private static readonly Rect BoostAction = new Rect(1024, 572, 108, 80);
    private static readonly Rect NovaAction = new Rect(1148, 552, 108, 100);
    private float SafeCanvasScale => Mathf.Min(Screen.safeArea.width / DesignWidth, Screen.safeArea.height / DesignHeight);
    private float GameHudWidth => Screen.safeArea.width / SafeCanvasScale;
    private float GameHudX(float x) => x * GameHudWidth / DesignWidth;
    private Rect GameHudRect(Rect rect) => new Rect(GameHudX(rect.x), rect.y, rect.width, rect.height);
    private Matrix4x4 GameHudMatrix(Rect safe, float scale, float offsetY)
        => Matrix4x4.TRS(new Vector3(safe.x, offsetY, 0), Quaternion.identity, new Vector3(scale, scale, 1));
    private Vector2 GameHudPoint(Vector2 screen)
    {
        Rect safe = Screen.safeArea;
        float scale = SafeCanvasScale;
        float offsetY = Screen.height - safe.yMax + (safe.height - DesignHeight * scale) * .5f;
        return new Vector2((screen.x - safe.x) / scale, (Screen.height - screen.y - offsetY) / scale);
    }
    private Vector2 WorldOrigin
    {
        get
        {
            Rect safe = Screen.safeArea;
            float scale = SafeCanvasScale;
            return new Vector2(Mathf.Round((640 - worldCamera.x * WorldZoom) * scale) / scale,
                Mathf.Round((400 - worldCamera.y * WorldZoom) * scale) / scale);
        }
    }

    private Rect WorldViewport
    {
        get
        {
            Rect safe = Screen.safeArea;
            float scale = SafeCanvasScale;
            float x = safe.x + (safe.width - DesignWidth * scale) * .5f;
            float y = Screen.height - safe.yMax + (safe.height - DesignHeight * scale) * .5f;
            return new Rect((-x / scale - WorldOrigin.x) / WorldZoom, (-y / scale - WorldOrigin.y) / WorldZoom,
                Screen.width / (scale * WorldZoom), Screen.height / (scale * WorldZoom));
        }
    }

    private void UiRound(Rect rect, Color color, float radius = 12)
        => PixelSurface(rect, color, radius <= 0 ? 0 : Mathf.Min(6, radius));

    private void UiCard(Rect rect, Color accent, bool selected = false)
    {
        PixelSurface(rect, selected ? UiBlue : Hex("dce5ed"), 4);
        PixelSurface(new Rect(rect.x + 2, rect.y + 2, rect.width - 4, rect.height - 4), selected ? Hex("eaf3fa") : UiPaper, 2);
    }

    private GUIStyle UiStyle(int size, Color color, bool bold = false, TextAnchor anchor = TextAnchor.MiddleLeft)
    {
        return new GUIStyle(GUI.skin.label) { font = bold ? academyFont : academyBodyFont, fontSize = size,
            alignment = anchor, wordWrap = true, richText = false, padding = new RectOffset(), normal = { textColor = color } };
    }

    private void UiText(string copy, Rect rect, int size = 22, bool bold = false, Color? color = null, TextAnchor anchor = TextAnchor.MiddleLeft)
        => GUI.Label(rect, copy, UiStyle(size, color ?? UiInk, bold, anchor));

    private void UiDot(Vector2 at, float radius, Color color) => DrawPixelEllipse(at, radius, radius, color);

    private void UiStroke(Vector2 from, Vector2 to, float thickness, Color color)
    {
        float unit = Mathf.Max(2, Mathf.Round(thickness));
        int count = Mathf.Max(1, Mathf.CeilToInt(Vector2.Distance(from, to) / (unit * .7f)));
        for (int i = 0; i <= count; i++)
        {
            Vector2 at = Vector2.Lerp(from, to, i / (float)count);
            Fill(Mathf.Round(at.x / 2) * 2 - unit / 2, Mathf.Round(at.y / 2) * 2 - unit / 2, unit, unit, color);
        }
    }

    private void DrawClearIcon(int glyph, Vector2 at, float scale, Color color)
        => DrawPixelIcon(glyph, at, scale, color);

    private string FriendlyUpgrade(Upgrade upgrade) => UpgradeName(upgrade);
    private string FriendlyBenefit(Upgrade upgrade) => upgrade == Upgrade.IonTurret ? "Stops groups of meteors. More towers cover more of your ship." :
        upgrade == Upgrade.CoreShield ? "Absorbs damage before Health. Recharges for each wave." : upgrade == Upgrade.SalvageRig ? "Increases metal recovered from enemy drops." :
        upgrade == Upgrade.PlasmaRifle ? "Adds another bolt to each burst, up to five bolts." : upgrade == Upgrade.OrbitDrones ? "Little robots help you shoot nearby meteors." : "Slowly repairs your ship during each meteor shower.";
}
