using UnityEngine;

// The pilot: walking, drawing, aiming and the plasma carbine.
public sealed partial class StarfallPlusGame
{
    private float pilotAimAngle = 90, pilotMuzzleFlash;
    private float pilotWeaponKick;
    private int pilotTargetId;
    private Texture2D carbineTexture;
    private Rect carbineUv;

    private void MovePilot(float dt)
    {
        Vector2 move = touchMove;
        if (Input.GetKey(KeyCode.W) || Input.GetKey(KeyCode.UpArrow)) move.y -= 1;
        if (Input.GetKey(KeyCode.S) || Input.GetKey(KeyCode.DownArrow)) move.y += 1;
        if (Input.GetKey(KeyCode.A) || Input.GetKey(KeyCode.LeftArrow)) move.x -= 1;
        if (Input.GetKey(KeyCode.D) || Input.GetKey(KeyCode.RightArrow)) move.x += 1;
        if (move.sqrMagnitude > 1) move.Normalize();
        pilotWalking = move.sqrMagnitude > 0;
        if (pilotWalking)
        {
            pilotWalkCycle += dt * 11;
            if (phase != Phase.Night || pilotTargetId == 0) AimPilot(AimAngle(move), dt);
        }
        float speed = 330 + Mathf.Min(16, UpgradeLevel(Upgrade.SalvageRig)) * 10;
        MoveOnDeck(move * speed * dt);
        UpdatePilotAbilities(move, dt);
    }

    // Anchor the larger suit to the deck. Menu portraits keep their authored framing.
    private float SuitScale => menuOpen ? 1f : 1.5f;
    private Vector2 SuitPoint(Vector2 offset) => pilotPosition + Vector2.up * 33 + (offset - Vector2.up * 33) * SuitScale;

    private void DrawPilot()
    {
        DrawPixelEllipse(pilotPosition + new Vector2(0, 33), 22 * SuitScale, 7 * SuitScale, new Color(.01f, .02f, .04f, .65f));
        float bob = PilotBob;
        bool behind = pilotFacing == 1;
        DrawPilotJetpack(bob);
        if (behind) DrawPilotWeapon();
        Vector2 spriteAt = SuitPoint(new Vector2(0, -11 + bob));
        float lean = pilotWalking && !reducedMotion ? Mathf.Sin(pilotWalkCycle) * 2.2f : 0;
        if (pilotTexture != null)
        {
            Matrix4x4 previous = GUI.matrix;
            GUI.matrix = LocalRotation(previous, lean, spriteAt);
            DrawTrimmedSprite(pilotTexture, pilotFrames[pilotFacing], spriteAt, 88 * SuitScale, Color.white);
            GUI.matrix = previous;
        }
        else { Fill(pilotPosition.x - 13, pilotPosition.y - 17, 26, 34, Cream); Fill(pilotPosition.x - 9, pilotPosition.y - 11, 18, 9, Cyan); }
        if (!behind) DrawPilotWeapon();
    }

    private void DrawPilotJetpack(float bob)
    {
        float flicker = reducedMotion ? .6f : .45f + .55f * Mathf.Abs(Mathf.Sin(corePulse * (pilotWalking ? 24 : 9)));
        float length = (pilotWalking ? 16 : 7) * flicker;
        Vector2 pack = SuitPoint(new Vector2(0, 9 + bob));
        Fill(pack.x - 11, pack.y - 7, 5, 15, Hex("627c8d"));
        Fill(pack.x + 6, pack.y - 7, 5, 15, Hex("627c8d"));
        Fill(pack.x - 9, pack.y - 5, 3, 10, Hex("d1dee4"));
        Fill(pack.x + 8, pack.y - 5, 3, 10, Hex("d1dee4"));
        if (length <= 1) return;
        Fill(pack.x - 8, pack.y + 8, 3, length, new Color(1f, .43f, .16f, .9f));
        Fill(pack.x + 7, pack.y + 8, 3, length, new Color(1f, .43f, .16f, .9f));
        Fill(pack.x - 7, pack.y + 9, 1, Mathf.Max(2, length - 4), new Color(1f, .83f, .48f, .95f));
        Fill(pack.x + 8, pack.y + 9, 1, Mathf.Max(2, length - 4), new Color(1f, .83f, .48f, .95f));
    }

    // Four authored body poses each have a fixed supporting hand. A pose change is
    // immediate; only small aiming corrections are eased, never a 180-degree orbit.
    private static readonly Vector2[] PilotGripOffsets = {
        new Vector2(-6, 0), new Vector2(23, -23), new Vector2(-20, -13), new Vector2(20, -13)
    };
    private static readonly float[] PilotFacingAngles = { 90, -90, 180, 0 };
    private void AimPilot(float wanted, float dt)
    {
        int facing = pilotFacing;
        if (Mathf.Abs(Mathf.DeltaAngle(PilotFacingAngles[facing], wanted)) > 52)
        {
            Vector2 direction = AimDirection(wanted);
            facing = Mathf.Abs(direction.x) > Mathf.Abs(direction.y) ? (direction.x < 0 ? 2 : 3) : (direction.y < 0 ? 1 : 0);
        }
        bool changedPose = facing != pilotFacing;
        pilotFacing = facing;
        pilotAimAngle = changedPose ? wanted : Mathf.MoveTowardsAngle(pilotAimAngle, wanted, 720 * dt);
    }
    private float PilotBob => reducedMotion ? 0 : pilotWalking ? Mathf.Abs(Mathf.Sin(pilotWalkCycle)) * -3 : Mathf.Sin(corePulse * 2) * .7f;
    private Vector2 PilotGunPivot => SuitPoint(PilotGripOffsets[pilotFacing] + new Vector2(0, PilotBob));
    private float PilotWeaponWidth => (pilotFacing < 2 ? 29 : 42) * SuitScale;
    private float PilotRecoil => pilotWeaponKick;
    private Vector2 PilotMuzzle => PilotGunPivot + AimDirection(pilotAimAngle) * (PilotWeaponWidth * .66f - PilotRecoil);

    private Meteor FindPilotTarget()
    {
        // Re-evaluate each frame: the pilot always tracks the closest live enemy in range.
        Meteor next = FindTarget(PilotGunPivot, 700);
        pilotTargetId = next == null ? 0 : next.Id;
        return next;
    }
    private Vector2 MouseWorldPosition()
    {
        Vector2 hud = GameHudPoint(Input.mousePosition);
        float sideInset = (GameHudWidth - DesignWidth) * .5f;
        Vector2 designPoint = new Vector2(hud.x - sideInset, hud.y);
        return (designPoint - WorldOrigin) / WorldZoom;
    }
    private void DrawManualAimReticle()
    {
        if (!pilotJournal.ManualAim || Application.isMobilePlatform || phase != Phase.Night || pauseOpen || menuOpen) return;
        Vector2 at = MouseWorldPosition();
        Color color = Hex("ff9a68");
        Fill(at.x - 15, at.y - 1, 30, 2, color);
        Fill(at.x - 1, at.y - 15, 2, 30, color);
        Fill(at.x - 3, at.y - 3, 6, 6, Hex("fff4d8"));
    }

    private void FirePilotWeapon(float dt)
    {
        fireTimer -= dt;
        bool mobileAimActive = Application.isMobilePlatform && touchAim.sqrMagnitude > .025f;
        // Daytime practice never changes the player's night aim preference.
        bool practice = phase == Phase.Day;
        bool manual = practice || pilotJournal.ManualAim;
        if (manual && !Application.isMobilePlatform)
        {
            Vector2 hud = GameHudPoint(Input.mousePosition);
            if (MenuAction.Contains(hud) || FloatingBotHit.Contains(InterfacePoint(Input.mousePosition))) return;
            if (practice && (!Input.GetMouseButton(0) || QuestionAction.Contains(hud)
                || BuildAction.Contains(hud) || LaunchAction.Contains(hud))) return;
        }
        Meteor target = manual ? null : FindPilotTarget();
        if (!manual && target == null) return;
        if (manual) pilotTargetId = 0;
        if (manual && Application.isMobilePlatform && !mobileAimActive) return;
        Vector2 intercept = manual && Application.isMobilePlatform ? PilotMuzzle + AssistedAimDirection(touchAim.normalized) * 800
            : manual ? PilotMuzzle + AssistedAimDirection((MouseWorldPosition() - PilotMuzzle).normalized) * 800
            : target.Position + target.Velocity * (Vector2.Distance(target.Position, PilotMuzzle) / 1050);
        float wanted = AimAngle(intercept - PilotMuzzle);
        AimPilot(wanted, dt);
        // Recompute from the new hand anchor after a body-pose change.
        if (manual && Application.isMobilePlatform) intercept = PilotMuzzle + AssistedAimDirection(touchAim.normalized) * 800;
        else if (manual) intercept = PilotMuzzle + AssistedAimDirection((MouseWorldPosition() - PilotMuzzle).normalized) * 800;
        else if (!manual) intercept = target.Position + target.Velocity * (Vector2.Distance(target.Position, PilotMuzzle) / 1050);
        wanted = AimAngle(intercept - PilotMuzzle);
        AimPilot(wanted, dt);
        if (fireTimer > 0 || (manual && !Application.isMobilePlatform && !Input.GetMouseButton(0))
            || Mathf.Abs(Mathf.DeltaAngle(pilotAimAngle, wanted)) > 7) return;
        int streams = RifleStreams;
        if (bolts.Count > 240 - streams) return;
        pilotMuzzleFlash = .095f;
        PlayShotSound(.32f);
        pilotWeaponKick = Mathf.Min(2.8f, pilotWeaponKick + 1.7f);
        Vector2 shotDirection = (intercept - PilotMuzzle).normalized;
        for (int i = 0; i < streams; i++)
        {
            float offset = (i - (streams - 1) * .5f) * 4.5f;
            Vector2 direction = Quaternion.Euler(0, 0, offset) * shotDirection;
            bolts.Add(new Bolt { Position = PilotMuzzle, Direction = direction, Speed = 1050, Damage = RifleDamage,
                Color = rifleLevels >= 8 ? Gold : LearnerAccent, Life = 1.35f, HitRadius = 8,
                Pierces = Mathf.Min(24, 3 + rifleLevels / 2 + astronautLevel / 5),
                SplashRadius = rifleLevels >= 8 ? Mathf.Min(65, 22 + rifleLevels) : 0 });
        }
        fireTimer = Mathf.Max(.05f, .13f / (1 + rifleLevels * .1f + astronautLevel * .018f));
    }

    // Corrects only small manual aiming errors on either platform. It never chooses a
    // target far away from the player's input direction.
    private Vector2 AssistedAimDirection(Vector2 direction)
    {
        if (direction.sqrMagnitude < .001f) return direction;
        direction.Normalize();
        float aimAngle = AimAngle(direction);
        Meteor candidate = null;
        float candidateAngle = float.PositiveInfinity;
        float candidateDistance = float.PositiveInfinity;
        foreach (Meteor enemy in meteors)
        {
            if (!enemy.Alive) continue;
            Vector2 toEnemy = enemy.Position - PilotMuzzle;
            float distance = toEnemy.magnitude;
            if (distance < 1 || distance > 850) continue;
            Vector2 predicted = enemy.Position + enemy.Velocity * (distance / 1050f);
            float angle = Mathf.Abs(Mathf.DeltaAngle(aimAngle, AimAngle(predicted - PilotMuzzle)));
            float window = 5.5f + Mathf.Atan2(enemy.Radius + 12, distance) * Mathf.Rad2Deg;
            if (angle > window) continue;
            if (angle < candidateAngle || Mathf.Approximately(angle, candidateAngle) && distance < candidateDistance)
            {
                candidate = enemy;
                candidateAngle = angle;
                candidateDistance = distance;
            }
        }
        if (candidate == null) return direction;
        Vector2 intercept = candidate.Position + candidate.Velocity * (candidateDistance / 1050f);
        float correction = Mathf.Clamp(Mathf.DeltaAngle(aimAngle, AimAngle(intercept - PilotMuzzle)) * .6f, -8f, 8f);
        return Quaternion.Euler(0, 0, correction) * direction;
    }

    private void DrawPilotWeapon()
    {
        Color energy = rifleLevels >= 8 ? Gold : LearnerAccent;
        Matrix4x4 previous = GUI.matrix;
        Vector2 pivot = PilotGunPivot;
        // Mirror horizontally in weapon space before the small local aim rotation.
        // Vertical poses keep their handedness, including when aim crosses straight up.
        bool left = pilotFacing == 2;
        float localAngle = pilotAimAngle - (left ? 180 : 0);
        GUI.matrix = LocalRotation(previous, localAngle, pivot)
            * Matrix4x4.Translate(new Vector3(pivot.x, pivot.y, 0))
            * Matrix4x4.Scale(new Vector3(left ? -1 : 1, 1, 1))
            * Matrix4x4.Translate(new Vector3(-pivot.x, -pivot.y, 0));
        float recoil = PilotRecoil, width = PilotWeaponWidth;
        float height = carbineTexture == null ? 13 : width * carbineUv.height * carbineTexture.height / Mathf.Max(1, carbineUv.width * carbineTexture.width);
        Rect body = new Rect(pivot.x - width * .34f - recoil, pivot.y - height * .32f, width, height);
        if (carbineTexture != null) GUI.DrawTextureWithTexCoords(body, LiveryTexture(carbineTexture), carbineUv);
        else Fill(body.x, body.y, body.width, body.height, PanelLight);
        // The glove is attached to the grip, not drawn along an orbit around the torso.
        Fill(pivot.x - 2 - recoil, pivot.y + 1, 5, 5, Ink);
        Fill(pivot.x - 1 - recoil, pivot.y + 1, 3, 3, Hex("a7b7cc"));
        GUI.matrix = previous;
        if (pilotMuzzleFlash > 0)
        {
            Vector2 direction = AimDirection(pilotAimAngle);
            DrawPixelMuzzle(PilotMuzzle, direction, 10, energy);
        }
    }
}
