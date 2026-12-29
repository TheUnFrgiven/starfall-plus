using UnityEngine;

public sealed partial class StarfallPlusGame
{
    private Vector2 floatingBot = new Vector2(82, 128);
    private int botZone = -1, botStop;
    private float botRest, botConsumeUntil;
    private static readonly Vector2[] BotNudges = { Vector2.zero, new Vector2(3, 1), new Vector2(0, 2), new Vector2(-3, 1) };
    private Vector2 FloatingBotAnchor
    {
        get
        {
            Rect safe = Screen.safeArea;
            float scale = SafeCanvasScale;
            float interfaceOffsetX = safe.x + (safe.width - DesignWidth * scale) * .5f;
            float homeCenterScreenX = safe.x + safe.width * (82f / DesignWidth);
            return new Vector2((homeCenterScreenX - interfaceOffsetX) / scale, 128);
        }
    }
    private Rect FloatingBotHit => new Rect(floatingBot.x - 44, floatingBot.y - 45, 88, 100);

    private bool UpdateFloatingBot(float dt)
    {
        if (guideOpen) return false;
        int zone = menuOpen && phase != Phase.Quiz ? 0 : phase == Phase.Quiz ? 1 : buildPanelOpen ? 2 : FieldControlsAvailable ? 3 : 4;
        Vector2 anchor = FloatingBotAnchor;
        if (botZone != zone) { botZone = zone; botStop = 1; floatingBot = anchor; botRest = 1; }
        Vector2 mouse = InterfacePoint(Input.mousePosition);
        bool hovering = FloatingBotHit.Contains(mouse);
        bool tapped = Input.touchCount == 0 && Input.GetMouseButtonDown(0) && hovering;
        foreach (Touch touch in Input.touches)
            if (touch.phase == TouchPhase.Began && FloatingBotHit.Contains(InterfacePoint(touch.position))) tapped = true;
        if (tapped)
        {
            return TryOpenBotAt(floatingBot);
        }
        if (hovering) botRest = .25f;
        botRest = Mathf.Max(0, botRest - dt);
        if (reducedMotion) { floatingBot = anchor; return false; }
        if (botRest <= 0)
        {
            Vector2 target = anchor + BotNudges[botStop];
            floatingBot = Vector2.MoveTowards(floatingBot, target, dt * 4);
            if (Vector2.Distance(floatingBot, target) < .5f) { botStop = (botStop + 1) % BotNudges.Length; botRest = 1.1f; }
        }
        return false;
    }

    private bool TryOpenBotAt(Vector2 point)
    {
        if (guideOpen || !FloatingBotHit.Contains(point)) return false;
        botConsumeUntil = Time.unscaledTime + .3f;
        OpenContextHelp();
        return true;
    }

    private void ConsumeBotPointer()
    {
        if (Time.unscaledTime < botConsumeUntil && Event.current.isMouse) Event.current.Use();
    }

    private void DrawFloatingBot()
    {
        if (guideOpen) return;
        Rect hit = FloatingBotHit;
        bool hover = hit.Contains(Event.current.mousePosition);
        DrawPixelEllipse(floatingBot + new Vector2(0, 42), 23, 5, new Color(.08f, .21f, .36f, .12f));
        if (botArt != null) DrawBotPortrait(new Rect(floatingBot.x - 42, floatingBot.y - 44, 84, 87));
        else DrawFallbackBot(floatingBot);
        if (hover)
        {
            // Keep the help label low and against the left edge so it cannot sit over
            // the top HUD notices while the bot is in its gameplay position.
            Rect bubble = new Rect(floatingBot.x - 68, Mathf.Clamp(floatingBot.y + 48, 8, 728), 136, 36);
            PixelSurface(bubble, UiPaper, 4);
            UiText("Tap Bot for help", bubble, 17, true, UiBlue, TextAnchor.MiddleCenter);
        }
        if (GUI.Button(hit, GUIContent.none, GUIStyle.none)) { botConsumeUntil = Time.unscaledTime + .3f; OpenContextHelp(); }
    }

    private void DrawFallbackBot(Vector2 center)
    {
        DrawPixelEllipse(center, 17, 18, Hex("143452"));
        DrawPixelEllipse(center, 13, 14, Hex("2b7191"));
        Fill(center.x - 8, center.y - 3, 16, 9, Hex("b9e7f2"));
        Fill(center.x - 5, center.y, 3, 3, Hex("ffae5d"));
        Fill(center.x + 2, center.y, 3, 3, Hex("ffae5d"));
        Fill(center.x - 2, center.y - 22, 4, 6, Hex("f2a552"));
        DrawPixelEllipse(center + new Vector2(0, -23), 3, 3, Hex("f2a552"));
        Fill(center.x - 16, center.y + 5, 5, 4, Hex("f2a552"));
        Fill(center.x + 11, center.y + 5, 5, 4, Hex("f2a552"));
    }
}
