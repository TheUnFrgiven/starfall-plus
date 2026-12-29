using UnityEngine;

public sealed partial class StarfallPlusGame
{
    private Vector2 floatingBot = new Vector2(1180, 230);
    private int botZone = -1, botStop;
    private float botRest, botConsumeUntil;
    private static readonly Vector2[][] BotRoutes = {
        new[] { new Vector2(1180, 230), new Vector2(1180, 540), new Vector2(1180, 70), new Vector2(940, 70), new Vector2(550, 70), new Vector2(940, 70), new Vector2(1180, 70) },
        new[] { new Vector2(1130, 51), new Vector2(1212, 51), new Vector2(1084, 51) },
        new[] { new Vector2(1225, 230), new Vector2(1225, 555), new Vector2(1225, 700) },
        // Stay clear of the task and notice strip, both sticks and the bottom actions.
        new[] { new Vector2(905, 316), new Vector2(786, 248), new Vector2(455, 268),
            new Vector2(170, 318), new Vector2(110, 396), new Vector2(315, 422),
            new Vector2(388, 564), new Vector2(678, 607), new Vector2(890, 535), new Vector2(964, 400) },
        new[] { new Vector2(80, 260), new Vector2(86, 403), new Vector2(64, 535) }
    };
    private Rect FloatingBotHit => new Rect(floatingBot.x - 44, floatingBot.y - 45, 88, 100);

    private bool UpdateFloatingBot(float dt)
    {
        if (guideOpen) return false;
        int zone = menuOpen && phase != Phase.Quiz ? 0 : phase == Phase.Quiz ? 1 : buildPanelOpen ? 2 : FieldControlsAvailable ? 3 : 4;
        Vector2[] route = BotRoutes[zone];
        if (botZone != zone) { botZone = zone; botStop = 1; floatingBot = route[0]; botRest = 1; }
        Vector2 mouse = InterfacePoint(Input.mousePosition);
        bool hovering = Input.touchCount == 0 && !Application.isMobilePlatform && FloatingBotHit.Contains(mouse);
        bool tapped = Input.touchCount == 0 && Input.GetMouseButtonDown(0) && hovering;
        foreach (Touch touch in Input.touches)
            if (touch.phase == TouchPhase.Began && FloatingBotHit.Contains(InterfacePoint(touch.position))) tapped = true;
        if (tapped)
        {
            return TryOpenBotAt(floatingBot);
        }
        MoveFloatingBot(dt, hovering);
        return false;
    }

    private void MoveFloatingBot(float dt, bool hovering)
    {
        Vector2[] route = BotRoutes[botZone];
        if (hovering) { botRest = .25f; return; }
        botRest = Mathf.Max(0, botRest - dt);
        if (reducedMotion) { floatingBot = route[0]; botStop = 1; return; }
        if (botRest <= 0)
        {
            floatingBot = Vector2.MoveTowards(floatingBot, route[botStop], dt * (botZone == 3 ? 82 : 34));
            if (Vector2.Distance(floatingBot, route[botStop]) < 1) { botStop = (botStop + 1) % route.Length; botRest = botZone == 3 ? .55f : .15f; }
        }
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
        if (guideOpen || botArt == null) return;
        Rect hit = FloatingBotHit;
        bool hover = hit.Contains(Event.current.mousePosition);
        float height = botZone == 3 ? 66 : 87;
        DrawPixelEllipse(floatingBot + new Vector2(0, height * .5f), 23, 5, new Color(.08f, .21f, .36f, .12f));
        DrawBotPortrait(new Rect(floatingBot - Vector2.one * (height / 2), Vector2.one * height));
        if (hover)
        {
            float y = floatingBot.y > 580 ? floatingBot.y - 86 : floatingBot.y + height * .5f + 6;
            Rect bubble = new Rect(Mathf.Clamp(floatingBot.x - 78, 4, DesignWidth - 160), y, 156, 36);
            PixelSurface(bubble, UiPaper, 4);
            UiText("Tap Bot for help", bubble, 17, true, UiBlue, TextAnchor.MiddleCenter);
        }
        if (GUI.Button(hit, GUIContent.none, GUIStyle.none)) { botConsumeUntil = Time.unscaledTime + .3f; OpenContextHelp(); }
    }
}
