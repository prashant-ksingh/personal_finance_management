// An accent colour and a background over any look (owner 2026-12-17, D18). Kept on this phone.
// The values are the website's (web/src/colours.ts).

const accentLabel = {'look': 'Default', 'blue': 'Blue', 'green': 'Green', 'violet': 'Violet', 'rose': 'Rose'};
const backLabel = {'look': 'Default', 'plain': 'Plain', 'sky': 'Sky', 'mint': 'Mint', 'sand': 'Sand'};

typedef Tint = ({int primary, int fill, int soft, int ink});

/// By day, at night.
const Map<String, (Tint, Tint)> tints = {
  'blue': ((primary: 0xFF1F5FD6, fill: 0xFF1F5FD6, soft: 0xFFE6EEFC, ink: 0xFF1747A6), (primary: 0xFF8AB4FF, fill: 0xFF2459C9, soft: 0xFF172640, ink: 0xFF9CC0FF)),
  'green': ((primary: 0xFF1F6F48, fill: 0xFF1F6F48, soft: 0xFFDFF0E6, ink: 0xFF17573A), (primary: 0xFF86D6A8, fill: 0xFF1F6F48, soft: 0xFF163324, ink: 0xFFA3E3BE)),
  'violet': ((primary: 0xFF6A3FB5, fill: 0xFF6A3FB5, soft: 0xFFECE4F9, ink: 0xFF522F8F), (primary: 0xFFC3A6FF, fill: 0xFF6A3FB5, soft: 0xFF2B2145, ink: 0xFFD4C0FF)),
  'rose': ((primary: 0xFFB0305A, fill: 0xFFB0305A, soft: 0xFFFBE2EA, ink: 0xFF8C2447), (primary: 0xFFFF9FBC, fill: 0xFFA32D54, soft: 0xFF43202E, ink: 0xFFFFB9CE)),
};
/// By day, at night: the page, and the quiet boxes on it.
const Map<String, ((int, int), (int, int))> backTints = {
  'plain': ((0xFFF5F5F5, 0xFFFAFAFA), (0xFF101010, 0xFF232323)),
  'sky': ((0xFFEAF1F8, 0xFFF5F9FD), (0xFF0B131D, 0xFF1A2635)),
  'mint': ((0xFFEBF4EE, 0xFFF5FAF7), (0xFF0B1510, 0xFF18281F)),
  'sand': ((0xFFF7F0E3, 0xFFFCF8F0), (0xFF17130B, 0xFF2A2317)),
};
