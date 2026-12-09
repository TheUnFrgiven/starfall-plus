using System.Globalization;

// Compares plain numeric game versions such as 0.2.0. A version that cannot be read never locks the
// game: an unexpected server value must not stop children from playing.
public static class StarfallGameVersion
{
    public static bool IsOlder(string current, string minimum)
    {
        if (!TryParse(current, out int[] have) || !TryParse(minimum, out int[] need)) return false;
        for (int i = 0; i < 3; i++) if (have[i] != need[i]) return have[i] < need[i];
        return false;
    }

    private static bool TryParse(string text, out int[] parts)
    {
        parts = new int[3];
        if (string.IsNullOrWhiteSpace(text)) return false;
        string[] pieces = text.Trim().Split('.');
        if (pieces.Length > 3) return false;
        for (int i = 0; i < pieces.Length; i++)
            if (!int.TryParse(pieces[i], NumberStyles.None, CultureInfo.InvariantCulture, out parts[i])) return false;
        return true;
    }
}
